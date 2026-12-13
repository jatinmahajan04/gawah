// Types shared by the flow state machines and the runner. React-free.
import type { Alternative, CallLine, Complaint, ListenResult, RuleResult, Slots } from '../types';
import type { PeriodAnswer } from '../parse/datetime';
import type { ComplaintBrief, IntentResult, ThreatOpinion } from '../llm';

export type Voice = 'gawah' | 'lender';
export type FlowName = 'complaint' | 'call' | 'ask';
export type Screen = 'home' | 'complaint' | 'call' | 'ask' | 'list' | 'letter' | 'settings';

/** What the state listens for. 'none' = say-only state that moves on by itself. */
export type Expect = 'none' | 'free' | 'yesno' | 'period' | 'slot';

/** What she said, as handed to a state's handlers. */
export type Input = {
  /** Every recognition alternative, best first. */
  alts: Alternative[];
  /** Best transcript (alts[0]), '' for say-only states. */
  text: string;
  yn?: 'yes' | 'no';
  period?: PeriodAnswer;
};

/** Where to go next. `prefix` is said before the target state's own line (e.g. "हाँ या नहीं में बताइए।"). */
/** again: the same question asked again after a non-answer (counts toward the on-screen fallback). */
export type Step = { to: string; prefix?: string; again?: boolean } | { end: true };

/** Side effects a flow may ask the runner / UI for. */
export type Effects = {
  now(): Date;
  showLetter(c: Complaint): void;
  setCall(v: CallView | null): void;
  /** Optional LLM slot extraction (never throws, resolves {} on any problem). */
  llmExtract?: (text: string) => Promise<Partial<Slots>>;
  /** Optional LLM: what she wants, when the rules cannot tell (null on any problem). */
  llmIntent?: (text: string, list: ComplaintBrief[]) => Promise<IntentResult | null>;
  /** Optional LLM: the fields her read-back correction changes ({} on any problem). */
  llmCorrect?: (story: string, draft: Partial<Slots>, correction: string) => Promise<Partial<Slots>>;
  /** Optional LLM: is what she described a threat? (null on any problem or no key). */
  llmThreat?: (text: string) => Promise<ThreatOpinion | null>;
  /** Live witness mode: record a real call (continuous speech + audio). Missing = not supported here. */
  recordCall?: (onLine: (text: string) => void) => Promise<WitnessResult>;
};

export type WitnessLine = { at: string; text: string };
export type WitnessResult = {
  startedAt: string;
  endedAt: string;
  lines: WitnessLine[];
  /** SHA-256 of the recorded audio and its key in the browser's audio store, when audio was captured. */
  audio?: { hash: string; id: string; bytes: number; mime: string };
  error?: string;
};

export type Handler<D> = (d: D, input: Input, fx: Effects) => Step | Promise<Step>;
/** input null = noise (empty / low confidence); otherwise a heard non-answer (parse failed). 'retry' = default policy. */
export type UnclearHandler<D> = (d: D, input: Input | null, fx: Effects) => Step | 'retry';
/** 'repeat' = default policy: repeat the question once, then "मैं यहीं हूँ..." and go idle. */
export type SilenceHandler<D> = 'repeat' | ((d: D, fx: Effects) => Step);

export type StateDef<D> = {
  /** Spoken on entering (and when the question is repeated). null = say nothing. */
  say: (d: D) => string | null;
  voice?: Voice;
  expect: Expect;
  /** She tells a story here: listen through pauses until she has finished (long-answer mode). */
  long?: boolean;
  /** Say-only states: called after `say`. yesno: called on a clear yes. period: with input.period set. */
  onInput: Handler<D>;
  onUnclear: UnclearHandler<D>;
  onSilence: SilenceHandler<D>;
  /** yesno states only: called on a clear no. */
  onNo: Handler<D> | null;
};

export type FlowDef<D, O = void> = {
  name: FlowName;
  initial: string;
  init: (opts: O, fx: Effects) => D;
  states: Record<string, StateDef<D>>;
};

/** What the call screen shows. */
export type CallView = {
  scenario: 'A' | 'B' | 'C' | 'live';
  /** Live witness mode: still recording, with a stop button. */
  recording?: boolean;
  lender: string;
  timeLabel: string;
  lines: CallLine[];
  rules: RuleResult[] | null;
  ended: boolean;
  complaintRef?: string;
};

export type LogLine = { id: number; who: 'gawah' | 'lender' | 'user'; text: string };

/** Speech I/O the runner needs. Real implementation: src/speech; tests: a fake. */
export type FlowIO = {
  speak(text: string, opts?: { voice?: Voice }): Promise<void>;
  cancelSpeech(): void;
  hear(opts?: { long?: boolean }): { result: Promise<ListenResult>; abort(): void };
  now(): Date;
  /** false = no SpeechRecognition (and not debug mode): never call hear(), use tap buttons. */
  recognitionSupported: boolean;
  llmExtract?: (text: string) => Promise<Partial<Slots>>;
  llmIntent?: Effects['llmIntent'];
  llmCorrect?: Effects['llmCorrect'];
  llmThreat?: Effects['llmThreat'];
  /** Start recording a live call; stop() ends it and done resolves with what was captured. */
  recordCall?: (onLine: (text: string) => void) => { done: Promise<WitnessResult>; stop(): void };
};

export type Snapshot = {
  screen: Screen;
  flow: FlowName | null;
  /** Current state id while a flow runs; 'start' | 'idle' | 'view' | 'pick' | 'done' otherwise. */
  state: string;
  /** Flow stopped after silence (or mic error); the mic button resumes the same state. */
  idle: boolean;
  speaking: boolean;
  listening: boolean;
  /** Latest spoken line (Gawah or the simulated lender). */
  caption: { who: 'gawah' | 'lender'; text: string } | null;
  log: LogLine[];
  showYesNo: boolean;
  /** After repeated failed tries on a spoken answer: a box to type it (for a family member or helper). */
  showText: boolean;
  /** Short Hindi message after a recognition error, null otherwise. */
  error: string | null;
  letter: Complaint | null;
  call: CallView | null;
};
