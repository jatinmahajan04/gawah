// Sarvam voice on top of the browser's speech: when a Sarvam key is saved, Gawah speaks with Bulbul and her
// answer is also recorded and transcribed by Saaras. Chrome still decides when she has finished speaking,
// and its text stays as a fallback, so a slow or failed Sarvam call never loses a turn.
import type { ListenResult } from '../types';
import type { ListenHandle } from './listen';
import { getSarvamKey, synthesize, transcribe, translate, SARVAM_MAX_AUDIO_MS } from '../sarvam';
import { activeLang, directAnswer, rememberLine, rememberOriginal, type Lang } from '../language';
import { speak as browserSpeak, cancelSpeech as browserCancel, type SpeakOptions } from './speak';

// ---------- listening ----------

let stream: Promise<MediaStream | null> | undefined;
const openMic = () =>
  (stream ??= navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => null) ?? Promise.resolve(null));

async function startRecorder() {
  const mic = await openMic();
  if (!mic || typeof MediaRecorder === 'undefined') return null;
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(mic);
  rec.ondataavailable = (e) => void (e.data.size && chunks.push(e.data));
  const started = Date.now();
  rec.start();
  return {
    /** Stop and hand back the clip, or null if it is too long for the quick transcription API. */
    stop: () =>
      new Promise<Blob | null>((resolve) => {
        const done = () => resolve(Date.now() - started > SARVAM_MAX_AUDIO_MS ? null : new Blob(chunks, { type: rec.mimeType }));
        if (rec.state === 'inactive') return done();
        rec.onstop = done;
        rec.stop();
      }),
  };
}

/** Put Saaras's transcript first and keep the browser's alternatives behind it. */
export function mergeTranscript(base: ListenResult, text: string | null): ListenResult {
  if (base.kind !== 'speech' || !text) return base;
  return { kind: 'speech', alternatives: [{ transcript: text, confidence: 0.95 }, ...base.alternatives.filter((a) => a.transcript !== text)] };
}

/** Her Marathi or Kannada turned into the Hindi the rules read; unchanged if translation fails. */
export async function toHindi(heard: ListenResult, saaras: string | null, lang: Lang): Promise<ListenResult> {
  if (heard.kind !== 'speech') return heard;
  const own = saaras ?? heard.alternatives[0]?.transcript;
  if (!own) return heard;
  const hindi = directAnswer(own) ?? (await translate(own, lang, 'hi-IN'));
  if (!hindi) return heard;
  rememberOriginal(hindi, own);
  return { kind: 'speech', alternatives: [{ transcript: hindi, confidence: 0.95 }] };
}

/** Wrap one browser listening turn. Without a key this returns the browser's handle untouched. */
export function listenWithSarvam(start: () => ListenHandle, keyterms: () => string[]): ListenHandle {
  if (!getSarvamKey()) return start();
  const lang = activeLang();
  const recording = startRecorder().catch(() => null);
  const base = start();
  let aborted = false;
  const result = base.result.then(async (r): Promise<ListenResult> => {
    const rec = await recording;
    const clip = await rec?.stop();
    if (aborted || r.kind !== 'speech') return r;
    const text = clip ? await transcribe(clip, keyterms(), { lang }) : null;
    const out = lang === 'hi-IN' ? mergeTranscript(r, text) : await toHindi(r, text, lang);
    return aborted ? { kind: 'aborted' } : out;
  });
  return {
    result,
    abort: () => {
      aborted = true;
      base.abort();
    },
  };
}

// ---------- speaking ----------

const cache = new Map<string, string>();
let turn = 0;
let stopCurrent: (() => void) | undefined;

function play(base64: string): Promise<boolean> {
  return new Promise((resolve) => {
    const audio = new Audio(`data:audio/mpeg;base64,${base64}`);
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      stopCurrent = undefined;
      audio.pause();
      resolve(ok);
    };
    stopCurrent = () => finish(true);
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.play().catch(() => finish(false));
  });
}

export async function speakWithSarvam(text: string, opts: SpeakOptions = {}): Promise<void> {
  if (!getSarvamKey() || typeof Audio === 'undefined') return browserSpeak(text, opts);
  cancelSarvam();
  const mine = turn;
  const voice = opts.voice === 'lender' ? 'lender' : 'gawah';
  const lang = activeLang();
  let line = text;
  if (lang !== 'hi-IN') {
    const other = await translate(text, 'hi-IN', lang);
    if (mine !== turn) return;
    if (!other) return browserSpeak(text, opts); // could not translate: say it in Hindi
    line = other;
    rememberLine(text, lang, other);
  }
  const id = `${lang}:${voice}:${line}`;
  const audio = cache.get(id) ?? (await synthesize(line, voice, { lang }));
  if (mine !== turn) return; // interrupted while the audio was being made
  if (audio) {
    cache.set(id, audio);
    if (await play(audio)) return;
    if (mine !== turn) return;
  }
  return browserSpeak(text, opts);
}

export function cancelSarvam(): void {
  turn++;
  stopCurrent?.();
  browserCancel();
}
