// The input bus used by flows. Real mic via listen(), or (in ?debug=1) typed text pushed by the debug box.
import type { ListenResult } from '../types';
import { listen, isRecognitionSupported, type ListenHandle, type ListenOptions } from './listen';

function searchParams(): URLSearchParams | null {
  if (typeof window === 'undefined' || !window.location) return null;
  return new URLSearchParams(window.location.search);
}

/** true when the page URL has ?debug=1. Safe in node (false). */
export function isDebugMode(): boolean {
  return searchParams()?.get('debug') === '1';
}

let debugMic: boolean | undefined;

/** In debug mode, also listen on the real mic in parallel (default: only if ?mic=1). */
export function setDebugMic(on: boolean): void {
  debugMic = on;
}

function debugMicEnabled(): boolean {
  return (debugMic ?? searchParams()?.get('mic') === '1') && isRecognitionSupported();
}

// ---- listening state -------------------------------------------------------

type ListeningListener = (listening: boolean) => void;
const listeners = new Set<ListeningListener>();
let active = 0;

/** Subscribe to listening on/off changes (for the mic indicator). Returns unsubscribe. */
export function onListeningChange(cb: ListeningListener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function isListening(): boolean {
  return active > 0;
}

function setActive(delta: number): void {
  const was = active > 0;
  active = Math.max(0, active + delta);
  const now = active > 0;
  if (was !== now) for (const cb of [...listeners]) cb(now);
}

// ---- debug queue -----------------------------------------------------------

type Waiter = (r: ListenResult) => void;
const waiters: Waiter[] = [];
const buffered: ListenResult[] = [];

function deliver(r: ListenResult): void {
  const w = waiters.shift();
  if (w) w(r);
  else if (isDebugMode()) buffered.push(r); // typed before the flow started listening
}

/**
 * Answer the current hear() as if spoken with confidence 1. Works in any mode while a hear() is
 * active (so on-screen हाँ / नहीं buttons can use it); only debug mode buffers it for a later hear().
 */
export function pushDebugText(text: string): void {
  deliver({ kind: 'speech', alternatives: [{ transcript: text, confidence: 1 }] });
}

/** Same as pushDebugText but with confidence 0.3, to exercise the "unclear" path. */
export function pushDebugLowConfidence(text: string): void {
  deliver({ kind: 'speech', alternatives: [{ transcript: text, confidence: 0.3 }] });
}

export function pushDebugSilence(): void {
  deliver({ kind: 'silence' });
}

/** Drop buffered debug inputs that no hear() has consumed yet. */
export function clearDebugQueue(): void {
  buffered.length = 0;
}

// ---- hear ------------------------------------------------------------------

/**
 * Next input for a flow. Outside debug mode: the mic (listen()); pushes also answer it.
 * In debug mode: the next pushed input; it never yields silence on its own. If the mic is enabled
 * in debug mode (setDebugMic / ?mic=1) a recognised utterance can win too; mic silence/errors are ignored.
 */
export function hear(opts: ListenOptions = {}): ListenHandle {
  const debug = isDebugMode();
  if (debug && buffered.length) {
    return { result: Promise.resolve(buffered.shift()!), abort() {} };
  }

  let settle!: (r: ListenResult) => void;
  const result = new Promise<ListenResult>((resolve) => (settle = resolve));
  let done = false;
  let mic: ListenHandle | undefined;

  const finish = (r: ListenResult) => {
    if (done) return;
    done = true;
    const i = waiters.indexOf(finish);
    if (i >= 0) waiters.splice(i, 1);
    mic?.abort();
    setActive(-1);
    settle(r);
  };

  setActive(1);
  waiters.push(finish);

  if (!debug) {
    mic = listen(opts);
    void mic.result.then(finish);
  } else if (debugMicEnabled()) {
    mic = listen(opts);
    void mic.result.then((r) => {
      if (r.kind === 'speech') finish(r);
    });
  }

  return { result, abort: () => finish({ kind: 'aborted' }) };
}
