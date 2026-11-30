import type { Alternative, ListenResult } from '../types';

export type ListenLang = 'hi-IN' | 'en-IN';
export type ListenOptions = { lang?: ListenLang; silenceMs?: number };
export type ListenHandle = { result: Promise<ListenResult>; abort(): void };

export const DEFAULT_SILENCE_MS = 8000;
/** Once she starts talking the silence timer stops; this caps one utterance so we never hang. */
const MAX_UTTERANCE_MS = 30000;
/** See normalizeAlternatives. */
const ZERO_CONFIDENCE_FALLBACK = 0.75;

function getRecognitionCtor(): WebSpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export function isRecognitionSupported(): boolean {
  return getRecognitionCtor() !== undefined;
}

/**
 * Trim, drop empty transcripts, sort by confidence (highest first).
 * Chrome on some platforms (notably Android and some Linux builds) reports confidence 0 for
 * every alternative even when recognition worked. If ALL confidences are exactly 0 we treat
 * them as 0.75 so real users are not rejected as "unclear"; a genuine low score (0 < c < 0.5)
 * is kept as is.
 */
export function normalizeAlternatives(raw: Alternative[]): Alternative[] {
  const alts = raw
    .map((a) => ({ transcript: a.transcript.trim(), confidence: Number.isFinite(a.confidence) ? a.confidence : 0 }))
    .filter((a) => a.transcript !== '');
  if (alts.length > 0 && alts.every((a) => a.confidence === 0)) {
    for (const a of alts) a.confidence = ZERO_CONFIDENCE_FALLBACK;
  }
  return alts.sort((a, b) => b.confidence - a.confidence);
}

/** One-shot recognition. The returned promise resolves exactly once and never rejects. */
export function listen(opts: ListenOptions = {}): ListenHandle {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    return { result: Promise.resolve({ kind: 'error', error: 'not-supported' }), abort() {} };
  }

  let settle!: (r: ListenResult) => void;
  const result = new Promise<ListenResult>((resolve) => (settle = resolve));
  let done = false;
  let heardSpeech = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Sound was heard but nothing usable came back (noise): an empty speech result, which the runner treats as unclear. */
  const NOISE: ListenResult = { kind: 'speech', alternatives: [] };

  let rec: WebSpeechRecognition;
  try {
    rec = new Ctor();
  } catch (e) {
    return { result: Promise.resolve({ kind: 'error', error: String(e) }), abort() {} };
  }

  const finish = (r: ListenResult, stopRecognizer: boolean) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    rec.onresult = rec.onerror = rec.onend = rec.onspeechstart = null;
    if (stopRecognizer) {
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    }
    settle(r);
  };

  rec.lang = opts.lang ?? 'hi-IN';
  rec.interimResults = false;
  rec.maxAlternatives = 3;
  rec.continuous = false;

  rec.onresult = (ev) => {
    const raw: Alternative[] = [];
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const res = ev.results[i];
      for (let j = 0; j < res.length; j++) raw.push({ transcript: res[j].transcript, confidence: res[j].confidence });
    }
    const alternatives = normalizeAlternatives(raw);
    finish(alternatives.length ? { kind: 'speech', alternatives } : NOISE, true);
  };
  rec.onerror = (ev) => {
    if (ev.error === 'no-speech') finish({ kind: 'silence' }, false);
    else if (ev.error === 'aborted') finish({ kind: 'aborted' }, false);
    else finish({ kind: 'error', error: ev.error || 'unknown' }, false);
  };
  // Ended without a result or error: noise if speech had started, otherwise nothing was heard.
  rec.onend = () => finish(heardSpeech ? NOISE : { kind: 'silence' }, false);
  rec.onspeechstart = () => {
    heardSpeech = true;
    clearTimeout(timer);
    timer = setTimeout(() => finish({ kind: 'silence' }, true), MAX_UTTERANCE_MS);
  };

  timer = setTimeout(() => finish({ kind: 'silence' }, true), opts.silenceMs ?? DEFAULT_SILENCE_MS);
  try {
    rec.start();
  } catch (e) {
    finish({ kind: 'error', error: String(e) }, false);
  }

  return { result, abort: () => finish({ kind: 'aborted' }, true) };
}
