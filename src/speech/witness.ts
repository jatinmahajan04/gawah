// Live witness mode: record a real phone call held on speaker next to the device. Continuous speech
// recognition turns both voices into lines as they are said; a MediaRecorder keeps the audio itself.
// Debug mode (?debug=1) reads typed lines instead, so the flow can be tested without a phone.
import type { WitnessLine, WitnessResult } from '../flow/types';
import { normalizeHi } from '../parse/numbers';
import { sha256Hex } from '../evidence';
import { saveAudio } from '../audioStore';
import { hear, isDebugMode } from './input';

/** Saying one of these ends the recording (also the stop button, or long silence). */
const STOP = ['कॉल खत्म', 'कॉल ख़त्म', 'रिकॉर्डिंग बंद', 'गवाह बस', 'call khatam', 'stop recording'].map(normalizeHi);
const isStop = (text: string) => STOP.some((s) => normalizeHi(text).includes(s));

/** Cap one recording so a forgotten session never runs forever. */
const MAX_MS = 10 * 60 * 1000;

export type WitnessSession = { done: Promise<WitnessResult>; stop(): void };

function recognitionCtor(): WebSpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export function isWitnessSupported(): boolean {
  return isDebugMode() || recognitionCtor() !== undefined;
}

export function recordCall(onLine: (text: string) => void): WitnessSession {
  return isDebugMode() ? debugSession(onLine) : liveSession(onLine);
}

/** Typed lines from the debug box; a pushed silence or a stop phrase ends it. */
function debugSession(onLine: (text: string) => void): WitnessSession {
  const startedAt = new Date().toISOString();
  const lines: WitnessLine[] = [];
  let stopped = false;
  let current: { abort(): void } | null = null;
  let finish!: () => void;
  const ended = new Promise<void>((r) => (finish = r));
  const done = (async (): Promise<WitnessResult> => {
    while (!stopped) {
      const h = hear();
      current = h;
      const r = await Promise.race([h.result, ended.then(() => null)]);
      if (!r || r.kind !== 'speech') break;
      const text = r.alternatives[0]?.transcript?.trim() ?? '';
      if (!text) continue;
      if (isStop(text)) break;
      lines.push({ at: new Date().toISOString(), text });
      onLine(text);
    }
    stopped = true;
    return { startedAt, endedAt: new Date().toISOString(), lines };
  })();
  return {
    done,
    stop: () => {
      stopped = true;
      current?.abort();
      finish();
    },
  };
}

function liveSession(onLine: (text: string) => void): WitnessSession {
  const startedAt = new Date().toISOString();
  const lines: WitnessLine[] = [];
  const Ctor = recognitionCtor();
  let stopped = false;
  let error: string | undefined;
  let rec: WebSpeechRecognition | null = null;
  let media: MediaRecorder | null = null;
  const held: { stream?: MediaStream } = {};
  const chunks: Blob[] = [];
  let finish!: () => void;
  const ended = new Promise<void>((r) => (finish = r));

  const stop = () => {
    if (stopped) return;
    stopped = true;
    try {
      rec?.stop();
    } catch {
      /* already stopped */
    }
    if (media && media.state !== 'inactive') media.stop();
    else finish();
  };

  // Speech: Chrome ends a continuous session on its own every so often, so restart until stopped.
  const startRec = () => {
    if (!Ctor || stopped) return;
    rec = new Ctor();
    rec.lang = 'hi-IN';
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (!res.isFinal) continue;
        const text = res[0]?.transcript?.trim() ?? '';
        if (!text) continue;
        if (isStop(text)) return stop();
        lines.push({ at: new Date().toISOString(), text });
        onLine(text);
      }
    };
    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'audio-capture') {
        error = ev.error;
        stop();
      }
    };
    rec.onend = () => {
      if (!stopped) setTimeout(startRec, 150);
    };
    try {
      rec.start();
    } catch {
      setTimeout(startRec, 300);
    }
  };

  if (!Ctor) {
    error = 'not-supported';
    stopped = true;
    finish();
  } else {
    startRec();
    // Audio: best effort. Without it the transcript is still sealed as evidence.
    navigator.mediaDevices
      ?.getUserMedia?.({ audio: true })
      .then((s) => {
        if (stopped || typeof MediaRecorder === 'undefined') {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        held.stream = s;
        media = new MediaRecorder(s);
        media.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        media.onstop = () => finish();
        media.start(1000);
      })
      .catch(() => {
        /* no audio: transcript only */
      });
  }
  const cap = setTimeout(stop, MAX_MS);

  const done = (async (): Promise<WitnessResult> => {
    await ended;
    clearTimeout(cap);
    held.stream?.getTracks().forEach((t) => t.stop());
    const out: WitnessResult = { startedAt, endedAt: new Date().toISOString(), lines };
    if (error) out.error = error;
    if (chunks.length) {
      const mime = chunks[0].type || 'audio/webm';
      const blob = new Blob(chunks, { type: mime });
      const hash = await sha256Hex(await blob.arrayBuffer());
      const id = `call-${startedAt}`;
      if (await saveAudio(id, blob)) out.audio = { hash, id, bytes: blob.size, mime };
    }
    return out;
  })();
  return { done, stop };
}
