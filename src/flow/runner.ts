// The flow engine: runs one flow (state table) at a time, applies the shared unclear / silence /
// error policy, and exposes an immutable snapshot for React (useSyncExternalStore). React-free.
import type { Alternative, Complaint, ListenResult } from '../types';
import { parseYesNo } from '../parse/yesno';
import { parsePeriodAnswer } from '../parse/datetime';
import type {
  Effects,
  FlowDef,
  FlowIO,
  Input,
  LogLine,
  Screen,
  Snapshot,
  StateDef,
  Step,
  UnclearHandler,
  Voice,
} from './types';

// ---------- shared lines + policy helpers ----------

export const UNCLEAR_LINE = 'आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए।';
/** Said once, on the 3rd unclear try, when the on-screen answer appears. */
export const SCREEN_YESNO_LINE = 'आवाज़ साफ़ नहीं आ रही। स्क्रीन पर हाँ या नहीं दबाइए।';
export const SCREEN_TEXT_LINE = 'आवाज़ साफ़ नहीं आ रही। कोई स्क्रीन पर लिखकर बता सकता है, या फिर से बोलिए।';
/** "आवाज़ साफ़ नहीं आई" is said at most this many times per question; after that, the screen takes over quietly. */
export const UNCLEAR_SPOKEN_MAX = 2;
export const IDLE_LINE = 'मैं यहीं हूँ, जब चाहें बोलिए।';
export const YESNO_HINT = 'हाँ या नहीं में बताइए।';
export const ERROR_LINE = 'कुछ गड़बड़ हो गई। माइक बटन दबाकर फिर से शुरू करें।';
export const MIN_CONFIDENCE = 0.5;
/** After this many unclear / non-answers on a yes/no question, big हाँ / नहीं buttons appear. */
export const YESNO_BUTTONS_AFTER = 3;
/** Failed tries (unclear speech or a non-answer) on a spoken answer before the typing box appears. */
export const TEXT_INPUT_AFTER = 3;
const MAX_LOG = 300;

/** Short Hindi message for a recognition error. */
export function errorMessage(error: string): string {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'माइक की इजाज़त नहीं मिली। इजाज़त दें, फिर माइक बटन दबाएँ।';
    case 'network':
      return 'इंटरनेट नहीं है, आवाज़ पहचान नहीं हो पाई। माइक बटन दबाकर फिर बोलिए।';
    case 'audio-capture':
      return 'माइक नहीं मिला। माइक बटन दबाकर फिर कोशिश करें।';
    case 'not-supported':
      return 'इस ब्राउज़र में आवाज़ पहचान नहीं है। Chrome में खोलें।';
    default:
      return 'माइक में दिक्कत आई। माइक बटन दबाकर फिर बोलिए।';
  }
}

/** True when the result is noise: no alternatives, or the best one has confidence < 0.5. */
export function isUnclear(alts: Alternative[]): boolean {
  return alts.length === 0 || !(alts[0].confidence >= MIN_CONFIDENCE) || !alts[0].transcript.trim();
}

const filled = (o: object) => Object.values(o).filter((v) => v !== undefined && v !== '').length;

/** Run `fn` on every alternative's transcript; keep the result that fills the most fields (ties: earlier wins). */
export function bestOf<T extends object>(alts: Alternative[], fn: (text: string) => T): T {
  let best: T | undefined;
  let score = -1;
  for (const a of alts) {
    const r = fn(a.transcript);
    const n = filled(r);
    if (n > score) {
      best = r;
      score = n;
    }
  }
  return best ?? fn('');
}

/** Re-ask the same question, with an optional lead-in. */
export const reask = (id: string, prefix?: string): Step => (prefix ? { to: id, prefix, again: true } : { to: id, again: true });

/** onUnclear for yes/no questions: noise -> default retry; a non-yes/no answer -> "हाँ या नहीं में बताइए। <question>". */
export function unclearYesNo<D>(id: string): UnclearHandler<D> {
  return (_d, input) => (input ? reask(id, YESNO_HINT) : 'retry');
}

/** onUnclear that always uses the default retry ("आवाज़ साफ़ नहीं आई..."). */
export const retry = (): 'retry' => 'retry';

// ---------- runner ----------

type IdleValue = ListenResult | 'resume';

const initialSnapshot = (): Snapshot => ({
  screen: 'home',
  flow: null,
  state: 'start',
  idle: false,
  speaking: false,
  listening: false,
  caption: null,
  log: [],
  showYesNo: false,
  showText: false,
  error: null,
  letter: null,
  call: null,
});

export class Runner {
  private snap: Snapshot = initialSnapshot();
  private readonly listeners = new Set<() => void>();
  private token = 0;
  private logId = 0;
  private hearHandle: { abort(): void } | null = null;
  private waiter: ((r: ListenResult) => void) | null = null;
  private idleResolve: ((v: IdleValue) => void) | null = null;
  private pending: ListenResult | null = null;
  private micBroken = false;
  /** Stop handle of a live witness recording, if one is running. */
  private witnessStop: (() => void) | null = null;
  private unclearCount = 0;
  /** Times the current state was asked again (a non-answer), for the typing fallback. */
  private retries = 0;
  private silenceCount = 0;
  private readonly io: FlowIO;

  constructor(io: FlowIO) {
    this.io = io;
  }

  // ----- React binding -----

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  getSnapshot = (): Snapshot => this.snap;

  private set(patch: Partial<Snapshot>): void {
    this.snap = { ...this.snap, ...patch };
    for (const cb of [...this.listeners]) cb();
  }

  private log(who: LogLine['who'], text: string): void {
    const log = [...this.snap.log, { id: ++this.logId, who, text }];
    this.set({ log: log.length > MAX_LOG ? log.slice(-MAX_LOG) : log });
  }

  // ----- public controls -----

  /** Run a flow from its initial state. Cancels whatever was running. Resolves when the flow ends or is cancelled. */
  async start<D, O>(flow: FlowDef<D, O>, opts: O): Promise<void> {
    this.cancel();
    const token = ++this.token;
    const alive = () => token === this.token;
    const fx: Effects = {
      now: () => this.io.now(),
      showLetter: (c: Complaint) => {
        if (alive()) this.set({ letter: c, screen: 'letter' });
      },
      setCall: (v) => {
        if (alive()) this.set({ call: v });
      },
      llmExtract: this.io.llmExtract,
      llmIntent: this.io.llmIntent,
      llmCorrect: this.io.llmCorrect,
      llmThreat: this.io.llmThreat,
      ...(this.io.recordCall
        ? {
            recordCall: (onLine: (text: string) => void) => {
              const s = this.io.recordCall!((t) => alive() && onLine(t));
              this.witnessStop = s.stop;
              return s.done.finally(() => {
                if (this.witnessStop === s.stop) this.witnessStop = null;
              });
            },
          }
        : {}),
    };
    this.unclearCount = 0;
    this.silenceCount = 0;
    // A new flow tries the mic again: a past error (e.g. a short network drop) must not leave it deaf.
    this.micBroken = false;
    this.set({
      flow: flow.name,
      screen: flow.name,
      state: flow.initial,
      idle: false,
      showYesNo: false,
      showText: false,
      error: this.io.recognitionSupported ? null : this.snap.error,
      call: flow.name === 'call' ? this.snap.call : null,
    });

    try {
      const d = flow.init(opts, fx);
      let step: Step = { to: flow.initial };
      let current = '';
      for (;;) {
        if (!alive()) return;
        if ('end' in step) {
          this.set({ flow: null, state: 'done', idle: false, showYesNo: false, showText: false, listening: false });
          return;
        }
        const id: string = step.to;
        const def: StateDef<D> | undefined = flow.states[id];
        if (!def) throw new Error(`unknown state ${flow.name}.${id}`);
        if (id !== current) {
          this.unclearCount = 0;
          this.silenceCount = 0;
          this.retries = 0;
          current = id;
        } else if (step.again) {
          this.retries++;
        }
        this.set({ state: id, idle: false, showYesNo: this.yesNoVisible(def), showText: this.textVisible(def) });

        // A question asked again after non-answers: twice in full, then once point to the screen, then quietly.
        const fails: number = step.again ? this.unclearCount + this.retries : 0;
        const line: string | null = fails > UNCLEAR_SPOKEN_MAX + 1 ? null : fails === UNCLEAR_SPOKEN_MAX + 1 ? this.screenLine(def) : def.say(d);
        const prefix = fails > UNCLEAR_SPOKEN_MAX ? undefined : step.prefix;
        const text = [prefix, line].filter(Boolean).join(' ');
        if (text) await this.say(text, def.voice);
        if (!alive()) return;

        if (def.expect === 'none') {
          step = await def.onInput(d, { alts: [], text: '' }, fx);
          continue;
        }
        const next: Step | null = await this.listenFor(def, d, fx, line, alive);
        if (!next) return; // cancelled
        step = next;
      }
    } catch (e) {
      console.error('[gawah] flow crashed', e);
      if (!alive()) return;
      this.set({ flow: null, state: 'done', idle: false, showYesNo: false, showText: false, listening: false });
      await this.say(ERROR_LINE);
    }
  }

  /** Abort the running flow cleanly: stop listening, cancel speech. */
  /** End a live witness recording (the stop button). The flow carries on with what was recorded. */
  stopWitness(): void {
    this.witnessStop?.();
  }

  cancel(): void {
    this.token++;
    this.witnessStop?.();
    this.witnessStop = null;
    this.waiter?.({ kind: 'aborted' });
    this.waiter = null;
    this.hearHandle?.abort();
    this.hearHandle = null;
    this.idleResolve?.('resume');
    this.idleResolve = null;
    this.pending = null;
    this.io.cancelSpeech();
    this.set({ flow: null, speaking: false, listening: false, idle: false, showYesNo: false, showText: false });
  }

  /** Switch screen (tabs). Aborts the running flow. */
  navigate(screen: Screen, state = 'idle'): void {
    this.cancel();
    this.set({ screen, state, call: screen === 'call' ? null : this.snap.call });
  }

  /** Show a saved complaint's letter. */
  openLetter(c: Complaint): void {
    this.cancel();
    this.set({ screen: 'letter', state: 'view', letter: c });
  }

  /**
   * The mic button. While speaking: interrupt and listen now. While idle: resume the same state (re-ask).
   * After a mic error: try the mic again. While listening: no-op. Returns false if no flow is running
   * (the UI then decides which flow to start).
   */
  micTap(): boolean {
    if (!this.snap.flow) return false;
    if (this.snap.speaking) {
      this.io.cancelSpeech();
      return true;
    }
    if (this.idleResolve) {
      this.micBroken = false;
      this.set({ error: this.io.recognitionSupported ? null : this.snap.error });
      this.idleResolve('resume');
      return true;
    }
    if (this.waiter && this.micBroken) {
      this.micBroken = false;
      this.set({ error: null });
      this.waiter({ kind: 'aborted' }); // listenFor loops and starts the mic again
    }
    return true;
  }

  /** Feed a tapped answer (हाँ / नहीं buttons) into the same pipeline as speech. */
  inject(text: string): void {
    if (!this.snap.flow) return;
    const r: ListenResult = { kind: 'speech', alternatives: [{ transcript: text, confidence: 1 }] };
    if (this.waiter) this.waiter(r);
    else if (this.idleResolve) this.idleResolve(r);
    else {
      this.pending = r; // taken by the next listen
      this.io.cancelSpeech();
    }
  }

  /** Forget the conversation (settings -> reset). */
  resetView(): void {
    this.cancel();
    this.snap = { ...initialSnapshot(), state: 'idle' };
    this.set({});
  }

  /** True while the runner waits for her (mic, tap buttons, or the mic button when idle). */
  get waiting(): boolean {
    return this.waiter !== null || this.idleResolve !== null;
  }

  // ----- internals -----

  private canListen(): boolean {
    return this.io.recognitionSupported && !this.micBroken;
  }

  private textVisible<D>(def: StateDef<D>): boolean {
    const typed = def.expect === 'free' || def.expect === 'slot' || def.expect === 'period';
    return typed && this.unclearCount + this.retries >= TEXT_INPUT_AFTER;
  }

  private screenLine<D>(def: StateDef<D>): string {
    return def.expect === 'yesno' ? SCREEN_YESNO_LINE : SCREEN_TEXT_LINE;
  }

  private yesNoVisible<D>(def: StateDef<D>): boolean {
    return def.expect === 'yesno' && (this.unclearCount + this.retries >= YESNO_BUTTONS_AFTER || !this.canListen());
  }

  private async say(text: string, voice: Voice = 'gawah'): Promise<void> {
    const who = voice === 'lender' ? 'lender' : 'gawah';
    this.log(who, text);
    this.set({ speaking: true, caption: { who, text } });
    try {
      await this.io.speak(text, { voice });
    } catch {
      /* speak never rejects; be safe anyway */
    }
    this.set({ speaking: false });
  }

  private waitInput(long = false): Promise<ListenResult> {
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      return Promise.resolve(p);
    }
    return new Promise<ListenResult>((resolve) => {
      let handle: { abort(): void } | null = null;
      const finish = (r: ListenResult) => {
        if (this.waiter !== finish) return;
        this.waiter = null;
        if (this.hearHandle === handle) this.hearHandle = null;
        handle?.abort();
        this.set({ listening: false });
        resolve(r);
      };
      this.waiter = finish;
      if (this.canListen()) {
        const h = this.io.hear({ long });
        handle = h;
        this.hearHandle = h;
        this.set({ listening: true });
        h.result.then(finish, (e: unknown) => finish({ kind: 'error', error: String(e) }));
      }
    });
  }

  private waitIdle(): Promise<IdleValue> {
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      return Promise.resolve(p);
    }
    this.set({ idle: true, listening: false });
    return new Promise<IdleValue>((resolve) => {
      this.idleResolve = (v) => {
        this.idleResolve = null;
        this.set({ idle: false });
        resolve(v);
      };
    });
  }

  /** Listen until the state produces a step. null = cancelled. */
  private async listenFor<D>(
    def: StateDef<D>,
    d: D,
    fx: Effects,
    question: string | null,
    alive: () => boolean,
  ): Promise<Step | null> {
    for (;;) {
      // No mic and the state is fine without an answer (e.g. the borrower's reply on a call): move on.
      if (!this.canListen() && def.onSilence !== 'repeat') return def.onSilence(d, fx);

      let r: ListenResult = await this.waitInput(def.long === true);
      if (!alive()) return null;

      if (r.kind === 'aborted') continue;

      if (r.kind === 'error') {
        const msg = errorMessage(r.error);
        this.micBroken = true;
        this.set({ error: msg, showYesNo: def.expect === 'yesno' });
        await this.say(msg);
        if (!alive()) return null;
        continue; // waits for tap buttons / mic button (or moves on, see top of loop)
      }

      if (r.kind === 'silence') {
        if (def.onSilence !== 'repeat') return def.onSilence(d, fx);
        this.silenceCount++;
        if (this.silenceCount === 1) {
          if (question) await this.say(question, def.voice);
          if (!alive()) return null;
          continue;
        }
        await this.say(IDLE_LINE);
        if (!alive()) return null;
        const v = await this.waitIdle();
        if (!alive()) return null;
        this.silenceCount = 0;
        if (v === 'resume') {
          if (question) await this.say(question, def.voice);
          if (!alive()) return null;
          continue;
        }
        r = v;
        if (r.kind !== 'speech') continue;
      }

      const step = await this.handleSpeech(def, d, fx, r.alternatives);
      if (!alive()) return null;
      if (step !== 'again') return step;
    }
  }

  private async handleSpeech<D>(def: StateDef<D>, d: D, fx: Effects, alts: Alternative[]): Promise<Step | 'again'> {
    const best = alts[0]?.transcript?.trim() ?? '';
    if (best) this.log('user', best);
    if (isUnclear(alts)) return this.unclear(def, d, fx, null);

    const input: Input = { alts, text: best };
    if (def.expect === 'yesno') {
      const yn = parseYesNo(alts);
      if (yn === 'yes') return def.onInput(d, { ...input, yn }, fx);
      if (yn === 'no' && def.onNo) return def.onNo(d, { ...input, yn }, fx);
      return this.unclear(def, d, fx, input);
    }
    if (def.expect === 'period') {
      for (const a of alts) {
        const period = parsePeriodAnswer(a.transcript);
        if (period) return def.onInput(d, { ...input, period }, fx);
      }
      return this.unclear(def, d, fx, input);
    }
    return def.onInput(d, input, fx);
  }

  private async unclear<D>(def: StateDef<D>, d: D, fx: Effects, input: Input | null): Promise<Step | 'again'> {
    const res = def.onUnclear(d, input, fx);
    // A re-ask step is counted once, when the question is asked again; other steps move on.
    if (res !== 'retry') return res;
    this.unclearCount++;
    if (def.expect === 'yesno' && this.unclearCount + this.retries >= YESNO_BUTTONS_AFTER) this.set({ showYesNo: true });
    if (this.textVisible(def)) this.set({ showText: true });
    // Never nag: twice by voice, then once point to the screen, then listen quietly.
    const fails = this.unclearCount + this.retries;
    if (fails <= UNCLEAR_SPOKEN_MAX) await this.say(UNCLEAR_LINE);
    else if (fails === UNCLEAR_SPOKEN_MAX + 1) await this.say(this.screenLine(def));
    return 'again';
  }
}
