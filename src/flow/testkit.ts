// Test helpers: a fake speak/hear FlowIO that plays a script of inputs. Used by src/flow/*.test.ts only.
import type { Alternative, ListenResult, Slots } from '../types';
import type { FlowDef, FlowIO, Voice } from './types';
import { Runner } from './runner';
import { getConsent, setConsent } from '../store';

/** Tests act as a returning user who already gave consent, unless a test asks for a first-time user. */
let firstTime = false;
export const asFirstTimeUser = () => {
  firstTime = true;
};

export type ScriptItem = string | ListenResult;

export const silence: ListenResult = { kind: 'silence' };
export const low = (t: string): ListenResult => ({ kind: 'speech', alternatives: [{ transcript: t, confidence: 0.3 }] });
export const alts = (...a: Alternative[]): ListenResult => ({ kind: 'speech', alternatives: a });
export const error = (e: string): ListenResult => ({ kind: 'error', error: e });

export const TEST_NOW = new Date(2026, 10, 29, 12, 0, 0);

export class FakeIO implements FlowIO {
  said: { text: string; voice: Voice }[] = [];
  queue: ListenResult[];
  hearCalls = 0;
  aborts = 0;
  /** True while a hear() is pending with nothing left in the script. */
  starved = false;
  recognitionSupported = true;
  llmExtract?: (text: string) => Promise<Partial<Slots>>;
  llmIntent?: FlowIO['llmIntent'];
  llmCorrect?: FlowIO['llmCorrect'];
  llmThreat?: FlowIO['llmThreat'];
  recordCall?: FlowIO['recordCall'];
  private pendingAbort: (() => void) | null = null;

  constructor(script: ScriptItem[] = []) {
    this.queue = script.map(toResult);
  }

  push(...items: ScriptItem[]): void {
    this.queue.push(...items.map(toResult));
  }

  now = (): Date => new Date(TEST_NOW);

  speak = async (text: string, opts?: { voice?: Voice }): Promise<void> => {
    this.said.push({ text, voice: opts?.voice ?? 'gawah' });
  };

  cancelSpeech = (): void => {};

  hear = (): { result: Promise<ListenResult>; abort(): void } => {
    this.hearCalls++;
    const next = this.queue.shift();
    if (next) return { result: Promise.resolve(next), abort() {} };
    this.starved = true;
    let resolve!: (r: ListenResult) => void;
    const result = new Promise<ListenResult>((r) => (resolve = r));
    const abort = () => {
      this.aborts++;
      this.starved = false;
      resolve({ kind: 'aborted' });
    };
    this.pendingAbort = abort;
    return {
      result,
      abort: () => {
        if (this.pendingAbort === abort) this.pendingAbort = null;
        abort();
      },
    };
  };

  get lines(): string[] {
    return this.said.map((s) => s.text);
  }
}

function toResult(x: ScriptItem): ListenResult {
  return typeof x === 'string' ? { kind: 'speech', alternatives: [{ transcript: x, confidence: 0.95 }] } : x;
}

/** Wait until the flow ended, is waiting for input the script does not have, or went idle. */
export async function settle(runner: Runner, io: FakeIO, done?: Promise<void>): Promise<void> {
  let finished = false;
  void done?.then(() => (finished = true));
  for (let i = 0; i < 500; i++) {
    await new Promise((r) => setTimeout(r, 0));
    const s = runner.getSnapshot();
    if (finished || s.idle || (runner.waiting && (io.starved || !s.listening))) return;
    if (!s.flow && s.state === 'done') return;
  }
  throw new Error(`flow did not settle (state ${runner.getSnapshot().state})`);
}

/** Start `flow` with a script and run until it needs more input. */
export async function play<D, O>(flow: FlowDef<D, O>, opts: O, script: ScriptItem[], io = new FakeIO(script)) {
  if (!firstTime && getConsent() === undefined) setConsent(true);
  firstTime = false;
  const runner = new Runner(io);
  const done = runner.start(flow, opts);
  await settle(runner, io, done);
  /** Answer the next listen and run until settled again. */
  const say = async (...items: ScriptItem[]) => {
    if (runner.getSnapshot().idle) {
      // Idle after silence: a tapped / typed answer goes straight in (like the हाँ / नहीं buttons).
      for (const it of items) runner.inject(typeof it === 'string' ? it : '');
    } else {
      io.push(...items);
      io.starved = false;
      kick(io); // wake the pending hear() so the runner listens again and takes the new item
    }
    await settle(runner, io, done);
  };
  return { io, runner, done, say };
}

/** Resolve the starved hear() with 'aborted' so the runner calls hear() again (and gets the queued item). */
function kick(io: FakeIO): void {
  const f = (io as unknown as { pendingAbort: (() => void) | null }).pendingAbort;
  (io as unknown as { pendingAbort: (() => void) | null }).pendingAbort = null;
  f?.();
}

/** A fake live call: these lines are "heard" one by one, then the recording ends (started at `start`). */
export function fakeCall(lines: string[], start: Date, extra: { audio?: boolean } = {}): NonNullable<FlowIO['recordCall']> {
  return (onLine) => {
    const at = (i: number) => new Date(start.getTime() + i * 5000).toISOString();
    lines.forEach((t) => onLine(t));
    return {
      done: Promise.resolve({
        startedAt: start.toISOString(),
        endedAt: at(lines.length),
        lines: lines.map((text, i) => ({ at: at(i), text })),
        ...(extra.audio ? { audio: { hash: 'a'.repeat(64), id: 'call-test', bytes: 1234, mime: 'audio/webm' } } : {}),
      }),
      stop: () => {},
    };
  };
}
