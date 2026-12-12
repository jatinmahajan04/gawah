// Sarvam voice on top of the browser's speech: when a Sarvam key is saved, Gawah speaks with Bulbul and her
// answer is also recorded and transcribed by Saaras. Chrome still decides when she has finished speaking,
// and its text stays as a fallback, so a slow or failed Sarvam call never loses a turn.
import type { ListenResult } from '../types';
import type { ListenHandle } from './listen';
import { getSarvamKey, synthesize, transcribe, SARVAM_MAX_AUDIO_MS } from '../sarvam';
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

/** Wrap one browser listening turn. Without a key this returns the browser's handle untouched. */
export function listenWithSarvam(start: () => ListenHandle, keyterms: () => string[]): ListenHandle {
  if (!getSarvamKey()) return start();
  const recording = startRecorder().catch(() => null);
  const base = start();
  let aborted = false;
  const result = base.result.then(async (r): Promise<ListenResult> => {
    const rec = await recording;
    const clip = await rec?.stop();
    if (aborted || r.kind !== 'speech' || !clip) return r;
    const text = await transcribe(clip, keyterms());
    return aborted ? { kind: 'aborted' } : mergeTranscript(r, text);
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
  const id = `${voice}:${text}`;
  const audio = cache.get(id) ?? (await synthesize(text, voice));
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
