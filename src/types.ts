// Shared types for every Gawah module. Keep this file the single source of truth.

/** One recognition hypothesis from SpeechRecognition (or typed debug input, confidence 1). */
export type Alternative = { transcript: string; confidence: number };

/** What a single listen() call produced. Alternatives are sorted by confidence, highest first. */
export type ListenResult =
  | { kind: 'speech'; alternatives: Alternative[] }
  | { kind: 'silence' } // nothing heard within the silence timeout (8 s)
  | { kind: 'aborted' } // cancelled by the app (e.g. user tapped mic again, flow changed)
  | { kind: 'error'; error: string }; // recognition error (network, not-allowed, ...)

/** sense of relative words: 'past' for complaints ("कल" = yesterday), 'future' for promises ("कल" = tomorrow). */
export type DateMode = 'past' | 'future';

export type Period = 'am' | 'pm';

/** Result of parsing a date/time phrase out of an utterance. */
export type ParsedDateTime = {
  /** Local calendar date YYYY-MM-DD, if a day was mentioned (आज, कल, परसों, weekday, "28 नवंबर", "5 तारीख"). */
  date?: string;
  /** Hour in 24h (0-23) once the period is known; raw 1-12 while ampmKnown is false. */
  hour?: number;
  minute?: number;
  /** false when an hour 1-12 was given with no part of day ("10 बजे") -> flow asks "सुबह या रात?". */
  ampmKnown: boolean;
  /** The fragment of text that matched, for evidence quotes. */
  text: string;
  /** The day comes from a vague phrase ("पिछले हफ्ते", "एक महीने पहले"), so it is about right, not exact. */
  approx?: boolean;
  /** "10 दिन से": the date is when it started, and it is still going on. */
  ongoing?: boolean;
  /** Her relative words for the day ("10 दिन पहले"), kept for the read-back. */
  rel?: string;
};

/**
 * Which RBI rulebook applies. Microfinance loans (the default for Gawah's users) follow the microfinance
 * directions: no recovery calls before 9 am or after 6 pm. Other loans follow the 12 Aug 2022 recovery-agent
 * circular: 8 am to 7 pm.
 */
export type LoanType = 'microfinance' | 'other';

/** Fields of a complaint, as filled from speech. undefined = not yet known. */
export type Slots = {
  lender?: string;
  datetime?: ParsedDateTime;
  /** What the agent said (quote / paraphrase from her words). */
  agentSaid?: string;
  /** true: agentSaid is the agent's own words (after "कहा", or her answer to "एजेंट ने क्या कहा?"); false: her account. */
  agentSaidQuoted?: boolean;
  /** Whether family / friends / neighbours were contacted or threatened to be told. */
  familyContacted?: boolean;
  /** The words that showed family contact (e.g. "मेरे भाई को भी फ़ोन किया"). */
  familyEvidence?: string;
  /** Number of calls that day; optional and never asked. */
  callCount?: number;
  /** Set only when she names the kind of loan; undefined means microfinance. */
  loanType?: LoanType;
};

/** Required slots in the order the flow asks for them. */
export type RequiredSlot = 'lender' | 'datetime' | 'agentSaid' | 'familyContacted';

export type RuleId = 1 | 2 | 3 | 4;
export type RuleStatus = 'pass' | 'fail' | 'unsure';
export type RuleResult = {
  id: RuleId;
  status: RuleStatus;
  /** Quote from the borrower's / caller's words that supports the status ('' if none). */
  evidence: string;
  titleHi: string;
  titleEn: string;
};

/** What the rule checker needs. */
export type RuleInput = {
  datetime?: ParsedDateTime;
  agentSaid?: string;
  familyContacted?: boolean;
  familyEvidence?: string;
  callCount?: number;
  loanType?: LoanType;
  /** Full raw text (all her utterances, or the call transcript) for keyword scanning. */
  transcript: string;
  /** Rule 2 already judged (rules + her own answer). Missing: any threat phrase counts, as on a recorded call. */
  threat?: ThreatVerdict;
};

export type ThreatVerdict = { verdict: 'yes' | 'no' | 'unsure'; quote?: string };

/** A promise the borrower made on a call, e.g. 2000 by the next 5th. */
export type PromiseRecord = {
  id: string;
  amount?: number;
  /** YYYY-MM-DD */
  date?: string;
  /** Her words. */
  text: string;
  callId?: string;
  confirmed: boolean;
  createdAt: string; // ISO
};

/** 'unknown': heard on a live call before she said who spoke. */
export type CallLine = { speaker: 'gawah' | 'lender' | 'borrower' | 'unknown'; text: string; at: string /* ISO */ };

export type CallRecord = {
  id: string; // 'A' | 'B' | 'C' plus timestamp suffix
  /** A, B, C: simulated calls. live: a real call recorded in witness mode. */
  scenario: 'A' | 'B' | 'C' | 'live';
  lender: string;
  /** Simulated call start, local YYYY-MM-DDTHH:mm */
  startedAt: string;
  transcript: CallLine[];
  rules: RuleResult[];
  promiseId?: string;
  complaintRef?: string;
};

/** One sealed piece of evidence. hash = SHA-256(prevHash + the item's other fields), so any later edit shows. */
export type EvidenceItem = {
  seq: number;
  at: string; // ISO
  who: 'borrower' | 'agent' | 'gawah' | 'unknown';
  kind: 'statement' | 'answer' | 'readback' | 'confirm' | 'line' | 'audio' | 'amendment' | 'assist';
  text: string;
  /** RBI rules this item alone breaks (agent lines). */
  ruleIds?: number[];
  /** SHA-256 of a recorded audio clip, for kind 'audio'. */
  audioHash?: string;
  prevHash: string;
  hash: string;
};

export type EvidenceSeal = { algo: 'SHA-256'; items: number; head: string };

export type ComplaintStatus = 'भेजी गई (डेमो)' | 'सहेजी गई' | 'रोकी गई (जाँच बाकी)';

export type CheckId = 'identity' | 'loan' | 'call' | 'evidence' | 'consistency' | 'corroboration';
export type CheckStatus = 'pass' | 'pending' | 'fail';
export type Check = { id: CheckId; status: CheckStatus; hi: string; en: string };
/** A: a call Gawah recorded. B: her statement with an exact day and time. C: anything less. */
export type EvidenceGrade = 'A' | 'B' | 'C';
/** 1: verified with evidence (fast lane). 2: verified, her word (regulator asks for the lender's recording). 3: held. */
export type Tier = 1 | 2 | 3;

/** Gawah's own checks before a complaint goes to the regulator. The lender is never asked or told. */
export type Verification = {
  checks: Check[];
  grade: EvidenceGrade;
  tier: Tier;
  /** Where it was sent, in order; empty when held. */
  routeHi: string[];
  routeEn: string[];
};

/** add: more detail. soften: takes back part of it. withdraw: asks to drop the complaint. */
export type AmendKind = 'add' | 'soften' | 'withdraw';
/** Something she said after filing. Appended and sealed; the original is never changed. */
export type Amendment = { at: string /* ISO */; text: string; kind: AmendKind; daysAfter: number };

export type Complaint = {
  /** GW-YYYYMMDD-NNN, date = filing date, NNN = sequence that day starting 001. */
  ref: string;
  createdAt: string; // ISO
  slots: Slots;
  rules: RuleResult[];
  status: ComplaintStatus;
  letterHi: string;
  letterEn: string;
  /** Call transcript attached as evidence when filed from a recorded call. */
  evidence?: CallLine[];
  source: 'spoken' | 'call';
  verification?: Verification;
  /** Hash-chained evidence and its seal (head = last item's hash). */
  chain?: EvidenceItem[];
  seal?: EvidenceSeal;
  /** Added after filing, oldest first. The original statement stays as it was. */
  amendments?: Amendment[];
};

/**
 * A complaint the router sent to a module that is not live yet (reserve) or to the general route.
 * Saved with where it would go, so nothing she says is lost.
 */
export type RoutedRecord = {
  /** GR-YYYYMMDD-NNN */
  ref: string;
  createdAt: string; // ISO
  moduleId: string;
  /** Her words. */
  text: string;
  /** First destination for this kind of complaint, in Hindi. */
  routeHi: string;
  status: 'सहेजी गई';
};

export type StoreData = {
  complaints: Complaint[];
  calls: CallRecord[];
  promises: PromiseRecord[];
  records?: RoutedRecord[];
  /** Her one-time consent to check her phone number and loan (asked once per device). */
  consent?: boolean;
};
