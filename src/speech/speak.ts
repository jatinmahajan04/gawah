import { isDebugMode } from './input';

export type Voice = 'gawah' | 'lender';
export type SpeakOptions = { voice?: Voice };

const VOICE_WAIT_MS = 1000;
/** Chrome stops long utterances after ~15 s; above this length we speak sentence by sentence. */
const CHUNK_CHARS = 160;
const DEBUG_MAX_MS = 50;

export function isSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof (window as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance === 'function'
  );
}

/** Expected upper bound on how long speaking `text` takes; after it, speak() waits only while the engine still speaks. */
export function safetyTimeoutMs(text: string): number {
  return 1200 + 90 * text.length;
}

/** Never wait longer than this, even if the engine still reports speaking (it can get stuck). */
export function hardCapMs(text: string): number {
  return 2 * (1200 + 120 * text.length);
}

const POLL_MS = 250;

let voicesPromise: Promise<SpeechSynthesisVoice[]> | undefined;

/** Voices often load asynchronously (Chrome); wait up to ~1 s for them. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  voicesPromise ??= new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      synth.removeEventListener?.('voiceschanged', done);
      const v = synth.getVoices();
      if (!v.length) voicesPromise = undefined; // try again next time
      resolve(v);
    };
    const t = setTimeout(done, VOICE_WAIT_MS);
    synth.addEventListener?.('voiceschanged', done);
  });
  return voicesPromise;
}

function hindiVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const norm = (l: string) => l.replace('_', '-').toLowerCase();
  const exact = voices.filter((v) => norm(v.lang) === 'hi-in');
  return exact.length ? exact : voices.filter((v) => norm(v.lang).startsWith('hi'));
}

/** Split on । . ? ! and pack sentences into chunks of at most CHUNK_CHARS. */
export function chunkText(text: string): string[] {
  const t = text.trim();
  if (t.length <= CHUNK_CHARS) return t ? [t] : [];
  const sentences = t.match(/[^।.?!]+[।.?!]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [t];
  const chunks: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && cur.length + 1 + s.length > CHUNK_CHARS) {
      chunks.push(cur);
      cur = s;
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

let pending: (() => void) | undefined;

/** Stop speaking and resolve any pending speak() promise. */
export function cancelSpeech(): void {
  const p = pending;
  pending = undefined;
  if (isSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
  }
  p?.();
}

/**
 * Speak Hindi text. Never rejects; resolves on end, error, cancel or a safety timeout.
 * In debug mode (?debug=1) it still speaks but resolves within 50 ms so flows are not blocked.
 */
export function speak(text: string, opts: SpeakOptions = {}): Promise<void> {
  cancelSpeech(); // one utterance at a time; resolves the previous caller
  const chunks = chunkText(text);
  if (!chunks.length) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (pending === finish) pending = undefined;
      resolve();
    };
    pending = finish;
    if (isDebugMode() || !isSynthesisSupported()) {
      timer = setTimeout(finish, isDebugMode() ? Math.min(safetyTimeoutMs(text), DEBUG_MAX_MS) : safetyTimeoutMs(text));
      if (!isSynthesisSupported()) return; // safety timer resolves
    }

    /**
     * Safety net for a missing onend. Starts once the utterances are queued (not during the voice wait), and
     * past the estimate keeps waiting while the engine still speaks, so the mic never opens on her own voice.
     */
    const startSafetyTimer = () => {
      if (done || isDebugMode()) return;
      const started = Date.now();
      const check = () => {
        if (done) return;
        const synth = window.speechSynthesis;
        if (!(synth.speaking || synth.pending)) return finish();
        if (Date.now() - started >= hardCapMs(text)) {
          try {
            synth.cancel();
          } catch {
            /* ignore */
          }
          return finish();
        }
        timer = setTimeout(check, POLL_MS);
      };
      timer = setTimeout(check, safetyTimeoutMs(text));
    };

    void loadVoices().then((voices) => {
      if (done) return;
      const hi = hindiVoices(voices);
      let voice = hi[0];
      let pitch = 1;
      let rate = 0.95;
      if (opts.voice === 'lender') {
        // A different voice if there is one, otherwise a lower pitch so it sounds like another person.
        voice = hi[1] ?? hi[0];
        pitch = hi[1] ? 0.9 : 0.8;
        rate = 1;
      }
      try {
        const synth = window.speechSynthesis;
        chunks.forEach((chunk, i) => {
          const u = new SpeechSynthesisUtterance(chunk);
          u.lang = 'hi-IN';
          if (voice) u.voice = voice;
          u.pitch = pitch;
          u.rate = rate;
          u.onerror = finish;
          if (i === chunks.length - 1) u.onend = finish;
          synth.speak(u);
        });
        startSafetyTimer();
      } catch {
        finish();
      }
    }, finish);
  });
}
