// The spoken complaint flow as an explicit state table. React-free.
import type { Alternative, AmendKind, Complaint, RequiredSlot, RoutedRecord, RuleResult, Slots, ThreatVerdict } from '../types';
import { QUESTIONS, wantsToStop, answerForSlot, datetimeOpen, datetimeQuestion, extractSlots, findFamily, findLender, hasSubstance, saysDontKnow, saysMoreThanACall, scanThreat } from '../parse/slots';
import { applyPeriod, mergeDateTime, parseDateTime } from '../parse/datetime';
import { parseYesNo } from '../parse/yesno';
import { normalizeHi } from '../parse/numbers';
import { ownWords } from '../language';
import { brokenRules, checkRules } from '../rules';
import { buildComplaint, readBackText } from '../complaint';
import { answerQuestion, findComplaint, getConsent, loadStore, sameName, nextRecordRef, nextSeq, saveComplaint, saveRecord, setConsent, speakableRef } from '../store';
import { amendComplaint, amendSavedLine, classifyAmendment } from '../amend';
import type { ComplaintBrief } from '../llm';
import { tokenize } from '../parse/numbers';
import { amendReadBack } from './ask';
import { filedLine, verify } from '../verify';
import { buildChain, ruleTags, sealOf, type EvidenceDraft } from '../evidence';
import { logCase } from '../cases';
import { moduleById, type ModuleDef } from '../modules/registry';
import { routeComplaint, routeTopicAnswer } from '../modules/router';
import type { Effects, FlowDef, Input, StateDef, Step } from './types';
import { YESNO_HINT, bestOf, reask, retry, unclearYesNo } from './runner';

export const GREETING = 'नमस्ते, मैं गवाह हूँ। बताइए, क्या हुआ?';
export const GREETING_AGAIN = 'बताइए, क्या हुआ?';
export const PERIOD_QUESTION = 'सुबह या रात?';
export const LENDER_AGAIN = 'कंपनी का नाम फिर से बताइए।';
export const EDIT_QUESTION = 'क्या बदलना है?';
export const EDIT_OPTIONS = 'कंपनी का नाम, दिन और समय, एजेंट की बात, या घरवालों की बात?';
// No "नहीं" anywhere in the question: an echo of its own last words must never read as her "no".
export const CONSENT_QUESTION =
  'शिकायत पक्की करने के लिए मैं क्रेडिट ब्यूरो से देखूँगी कि इस कंपनी में आपका लोन चल रहा है। आपका नंबर इसी फ़ोन से लिया जाएगा, और यह बात लेंडर से छुपी रहेगी। क्या मैं यह जाँच कर लूँ?';
/** Asked once after a "no": a no means the complaint is held, so make sure she meant it. */
export const CONSENT_AGAIN = 'जाँच के बिना शिकायत RBI को भेजी नहीं जा सकेगी, सिर्फ़ सहेजी जाएगी। जाँच कर लूँ?';

/** Consent states shared by every flow that files. Only a yes is remembered; after a no she is asked again next time. */
export function consentStates<D>(): Record<'consent' | 'consentAgain', StateDef<D>> {
  return {
    consent: {
      say: () => CONSENT_QUESTION,
      expect: 'yesno',
      onInput: () => {
        setConsent(true);
        return { to: 'file' };
      },
      onNo: () => ({ to: 'consentAgain' }),
      onUnclear: unclearYesNo('consent'),
      onSilence: 'repeat',
    },
    consentAgain: {
      say: () => CONSENT_AGAIN,
      expect: 'yesno',
      onInput: () => {
        setConsent(true);
        return { to: 'file' };
      },
      onNo: () => ({ to: 'file' }),
      onUnclear: unclearYesNo('consentAgain'),
      onSilence: 'repeat',
    },
  };
}
export const SAVED_LINE = 'रिकॉर्ड सहेज लिया गया।';
export const NOT_SAVED_LINE = 'ठीक है, रिकॉर्ड नहीं सहेजा।';
const NOT_UNDERSTOOD = 'माफ़ कीजिए, समझ नहीं आया।';
export const TOPIC_QUESTION = 'किस बारे में शिकायत है? लोन, राशन, या कुछ और?';
export const LOAN_AGAIN = 'ठीक है। बताइए, एजेंट ने क्या किया और कब?';
const VAGUE_PREFIX = 'ज़रूर।';

/** What Gawah says after saving a complaint for a module that is not live yet, or for the general route. */
export function routedLine(m: ModuleDef, ref: string): string {
  const where = m.route[0]?.hi ?? 'सही विभाग';
  if (m.status === 'reserve')
    return `${m.titleHi} की शिकायत दर्ज करने की सुविधा जल्द शुरू होगी। आपकी बात सहेज ली है, नंबर ${speakableRef(ref)}। यह ${where} को जाएगी।`;
  return `यह शिकायत अभी मैं सीधे दर्ज नहीं करती, पर आपकी बात सहेज ली है, नंबर ${speakableRef(ref)}। ऐसी शिकायत ${where} पर जाती है।`;
}

export type ComplaintOpts = { greet?: boolean };

export type ComplaintData = {
  /** Half answers to "किससे बात की?" so far. */
  halfFamily?: number;
  /** Rule 2's judgement, keyed by the text it judged, so a correction judges again. */
  threat?: { text: string; tries?: number; ask?: { quote: string; rules: 'weak' | 'none'; ai: string }; verdict?: ThreatVerdict };
  greet: boolean;
  slots: Slots;
  lenderConfirmed: boolean;
  /** Fields she could not answer after two tries: not asked again. */
  skipped: Partial<Record<RequiredSlot | 'period', boolean>>;
  /** Non-answers per field, for the skip rule. */
  tries: Partial<Record<RequiredSlot | 'period', number>>;
  /** Her first description, and later answers tagged by field (for the rules' keyword scan). */
  desc: string;
  answers: { slot: RequiredSlot; text: string }[];
  rules: RuleResult[];
  editTries: number;
  complaint?: Complaint;
  /** Router: her words while the topic is being settled, the chosen non-loan module, vague openers so far. */
  pending: string;
  moduleId?: string;
  vagueTries: number;
  record?: RoutedRecord;
  /** Everything she said and confirmed, with times, for the evidence chain. */
  log: EvidenceDraft[];
  /** "किससे बात की?" already asked after a bare "हाँ" to the family question. */
  askedFamilyWho: boolean;
  /** She seems to be updating a complaint she already filed: which one, what she said, and the reply. */
  update?: { ref: string; text: string; line?: string; hint?: AmendKind };
  /** Answer to a question she asked at the start (the LLM saw it was a question, not a complaint). */
  answerLine?: string;
};

// "पहले वाली शिकायत…", "अब कोई दिक्कत नहीं", "मामला सुलझ गया": about a complaint she already filed.
const UPDATE_RE =
  /(?:पहले|पिछली|पिछले|उसी|उस|मेरी|अपनी)\s+(?:वाली\s+)?(?:शिकायत|complaint)\s+(?:में|मे)|शिकायत\s+(?:में|मे)\s+(?:कुछ\s+)?(?:जोड़|जोड|बदल)|अब\s+(?:कोई|कुछ)\s+(?:दिक्कत|दिक़्क़त|परेशानी|समस्या|issue|problem|tension)\s+(?:नहीं|नही)|सब\s+ठीक\s+हो\s+गया|मामला\s+(?:सुलझ|खत्म|ख़त्म)|(?:no|koi)\s+(?:issue|dikkat)/i;

/** A complaint she already filed that these words seem to change, or null for a new complaint. */
export function updateTarget(text: string): Complaint | null {
  const list = loadStore().complaints;
  if (!list.length) return null;
  if (!UPDATE_RE.test(text) && classifyAmendment(text) === 'add') return null;
  const named = findComplaint(text, list);
  if (named) return named;
  return [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
}

export const UPDATE_PREFIX = 'यह आपकी पहले वाली शिकायत के बारे में लगता है।';

/** She said she does not want to file: stop, keep nothing. */
export const STOPPED_LINE = 'ठीक है, शिकायत नहीं भेजी और कुछ सहेजा नहीं गया। जब चाहें, माइक दबाकर फिर से बताइए।';
export const NOT_STARTED_LINE = 'ठीक है, कोई शिकायत दर्ज नहीं की। जब चाहें, माइक दबाकर बताइए।';
const WITHDRAW_WORD = /वापस|wapas|withdraw/i;

// States where "शिकायत नहीं करवानी" cannot mean stop: nothing is being collected there.
const NO_STOP = new Set(['greeting', 'readBack', 'file', 'filed', 'updated', 'answered', 'routedSaved', 'notSaved', 'stopped', 'notStarted']);

/** Any state that listens: "मुझे शिकायत नहीं दर्ज करवानी" ends the complaint there, before anything is saved. */
function withStop(states: FlowDef<ComplaintData, ComplaintOpts>['states']): FlowDef<ComplaintData, ComplaintOpts>['states'] {
  const out: FlowDef<ComplaintData, ComplaintOpts>['states'] = {};
  for (const [id, def] of Object.entries(states)) {
    if (NO_STOP.has(id) || def.expect === 'none') {
      out[id] = def;
      continue;
    }
    const onNo = def.onNo;
    // At the check question, "जाँच नहीं करवानी" is a no to the check; only "शिकायत नहीं…" stops.
    const stops = (t: string) => wantsToStop(t) && (!id.startsWith('consent') || COMPLAINT_WORD.test(t));
    out[id] = {
      ...def,
      onInput: (d, input, fx) => (stops(input.text) ? { to: 'stopped' } : def.onInput(d, input, fx)),
      onNo: onNo ? (d, input, fx) => (stops(input.text) ? { to: 'stopped' } : onNo(d, input, fx)) : null,
    };
  }
  return out;
}

export const FAMILY_WHO = 'किससे बात की? घर में किसी से, पड़ोसी से, या किसी और से?';
/** Rule-based tries on a field before the optional LLM reads her answer (with her whole story for context). */
export const LLM_AFTER_TRIES = 1;
/** Non-answers on a field before it is skipped. */
const SKIP_TRIES = 2;
/** What the agent did is the complaint itself: keep asking (the typing box appears at the 3rd try) before giving up. */
const SKIP_AFTER: Partial<Record<RequiredSlot, number>> = { agentSaid: 5 };

const logHer = (d: ComplaintData, fx: Effects, kind: EvidenceDraft['kind'], text: string) => {
  if (!text) return;
  const ruleIds = kind === 'statement' || kind === 'answer' ? ruleTags(text) : [];
  d.log.push({ at: fx.now().toISOString(), who: 'borrower', kind, text, ...(ruleIds.length ? { ruleIds } : {}) });
  // Spoken in another language: her own words are sealed beside the Hindi translation.
  const own = ownWords(text);
  if (own) d.log.push({ at: fx.now().toISOString(), who: 'borrower', kind, text: own });
};

const now = (fx: Effects) => fx.now();

// ---------- the optional LLM fallbacks: guarded, logged, and always read back to her ----------

/** Everything she has said in this conversation, in order. */
const storyOf = (d: ComplaintData) => d.log.filter((x) => x.who === 'borrower').map((x) => x.text).join(' । ');

const FIELD_HI: Record<string, string> = { lender: 'कंपनी', datetime: 'दिन और समय', agentSaid: 'एजेंट की बात', familyContacted: 'घरवालों की बात' };

/** Sealed note that the LLM helped read these fields; she still confirms them at the read-back. */
function logAssist(d: ComplaintData, fx: Effects, fields: string[]): void {
  if (!fields.length) return;
  d.log.push({
    at: fx.now().toISOString(),
    who: 'gawah',
    kind: 'assist',
    text: `AI सहायता से समझा: ${fields.map((f) => FIELD_HI[f] ?? f).join(', ')} (पढ़कर सुनाने पर उनकी पुष्टि ज़रूरी)`,
  });
}

const words = (t: string) => tokenize(t).map((x) => x.norm).filter((w) => w.length > 1);
/** Most of these words were actually said (allowing one-letter slips from speech recognition). */
function saidBy(candidate: string, her: string, share = 0.6): boolean {
  const c = words(candidate);
  const h = words(her);
  if (!c.length) return false;
  return c.filter((w) => h.some((x) => sameName(x, w))).length / c.length >= share;
}
const HAS_TIME_WORD = /\d|एक|दो|तीन|चार|पाँच|पांच|छह|छः|सात|आठ|नौ|दस|ग्यारह|बारह|साढ़े|सवा|पौने|बजे|baje/i;

/**
 * What the LLM returned, kept only where it is backed by her own words: a company or the agent's words
 * must have been said, a time needs a number she said, a date cannot be in the future or over a year old.
 */
export function guardSlots(got: Partial<Slots>, her: string, today: Date): Partial<Slots> {
  const out: Partial<Slots> = {};
  if (got.lender && saidBy(got.lender.replace(/फ़?ाइनेंस|finance/gi, ''), her, 1)) out.lender = got.lender;
  if (got.agentSaid && saysMoreThanACall(got.agentSaid, got.lender) && saidBy(got.agentSaid, her)) out.agentSaid = got.agentSaid;
  const dt = got.datetime;
  if (dt) {
    const keep = { ...dt };
    if (keep.date) {
      const t = new Date(`${keep.date}T12:00:00`);
      const age = (today.getTime() - t.getTime()) / 86400000;
      if (Number.isNaN(age) || age < -1 || age > 400) delete keep.date;
    }
    if (keep.hour !== undefined && !HAS_TIME_WORD.test(her)) {
      delete keep.hour;
      delete keep.minute;
    }
    if (keep.date || keep.hour !== undefined) out.datetime = keep;
  }
  if (got.familyContacted === true && got.familyEvidence && saidBy(got.familyEvidence, her, 0.5)) {
    out.familyContacted = true;
    out.familyEvidence = got.familyEvidence;
  }
  return out;
}

/** Fallback 2: after her story, one LLM read of the whole story for what the rules missed. Never overwrites. */
async function fillGaps(d: ComplaintData, text: string, fx: Effects): Promise<void> {
  const s = d.slots;
  if (!fx.llmExtract || (s.agentSaid && s.lender && !datetimeOpen(s.datetime))) return;
  try {
    const got = guardSlots(await fx.llmExtract(text), text, now(fx));
    const used: string[] = [];
    if (!s.agentSaid && got.agentSaid) {
      s.agentSaid = got.agentSaid;
      used.push('agentSaid');
    }
    if (!s.lender && got.lender) {
      s.lender = got.lender;
      used.push('lender');
    }
    if (datetimeOpen(s.datetime) && got.datetime) {
      const before = JSON.stringify(s.datetime);
      s.datetime = mergeDateTime(s.datetime, got.datetime);
      if (JSON.stringify(s.datetime) !== before) used.push('datetime');
    }
    if (s.familyContacted === undefined && got.familyContacted) {
      s.familyContacted = true;
      s.familyEvidence = got.familyEvidence;
      used.push('familyContacted');
    }
    logAssist(d, fx, used);
    if (used.length) logCase({ said: text, rules: 'miss', field: used.join(','), ai: 'filled', her: null }, s.lender);
  } catch {
    /* rules stand */
  }
}

const briefs = (list: Complaint[]): ComplaintBrief[] =>
  list.map((c) => ({ ref: c.ref, lender: c.slots?.lender ?? '', date: String(c.createdAt).slice(0, 10) }));
const COMPLAINT_WORD = /शिकायत|कंप्लेंट|कम्प्लेंट|complaint|shikayat/i;
const QUESTION_WORD = /क्या\s+हुआ|कहाँ|कहां|कितनी|स्टेटस|स्टेट्स|status|पहुँची|पहुंची|जवाब\s+आया|बताओ|बताइए|kya\s+hua/i;

/**
 * Fallback 1 is asked only when the rules cannot tell what she wants: she has complaints, and she talks
 * about a complaint, or names one of those companies without telling a new incident (no agent words, no time).
 */
function intentUnclear(text: string, slots: Slots): boolean {
  const list = loadStore().complaints;
  if (!list.length) return false;
  if (COMPLAINT_WORD.test(text)) return true;
  return Boolean(findComplaint(text, list)) && !slots.agentSaid && !slots.datetime;
}

// ---------- helpers ----------

/** Fill fields that are still missing from a later utterance; datetime parts are merged. */
function fillMissing(d: ComplaintData, ex: Slots): void {
  const s = d.slots;
  if (ex.lender && !s.lender) {
    s.lender = ex.lender;
    d.lenderConfirmed = false;
  }
  if (ex.datetime && (!s.datetime || s.datetime.hour === undefined)) s.datetime = mergeDateTime(s.datetime, ex.datetime);
  if (ex.agentSaid && !s.agentSaid) s.agentSaid = ex.agentSaid;
  if (ex.familyContacted !== undefined && s.familyContacted === undefined) {
    s.familyContacted = ex.familyContacted;
    if (ex.familyEvidence) s.familyEvidence = ex.familyEvidence;
  }
  if (ex.callCount !== undefined && s.callCount === undefined) s.callCount = ex.callCount;
}

/**
 * What to do next. The complaint's substance comes first: what the agent did, then when (each answer is
 * checked for substance as it comes in), then the company, then family. The RBI rules run once all of it
 * is in, just before the read-back, because the family answer decides rule 3.
 */
export function nextStep(d: ComplaintData): Step {
  const s = d.slots;
  const dt = s.datetime;
  if (!s.agentSaid && !d.skipped.agentSaid) return { to: 'ask-agentSaid' };
  if (dt && dt.hour !== undefined && !dt.ampmKnown && !d.skipped.period) return { to: 'askPeriod' };
  if (datetimeOpen(dt) && !d.skipped.datetime) return { to: 'ask-datetime' };
  if (!s.lender && !d.skipped.lender) return { to: 'ask-lender' };
  if (s.lender && !d.lenderConfirmed) return { to: 'confirmLender' };
  if (s.familyContacted === undefined && !d.skipped.familyContacted) return { to: 'ask-familyContacted' };
  if (s.familyContacted === true && !s.familyEvidence && !d.askedFamilyWho) return { to: 'familyWho' };
  return { to: 'readBack' };
}

/**
 * A non-answer: ask once more. After LLM_AFTER_TRIES rule-based tries, and only then, the optional LLM reads
 * her answer; whatever it returns is used only for this field. Still nothing: skip the field.
 */
function skipOrReask(d: ComplaintData, key: RequiredSlot | 'period', id: string): Step {
  d.tries[key] = (d.tries[key] ?? 0) + 1;
  if (d.tries[key]! >= SKIP_TRIES) {
    d.skipped[key] = true;
    return nextStep(d);
  }
  return reask(id, NOT_UNDERSTOOD);
}

async function nonAnswer(d: ComplaintData, key: RequiredSlot, id: string, fx?: Effects, text = ''): Promise<Step> {
  const tries = (d.tries[key] = (d.tries[key] ?? 0) + 1);
  const miss = (ai: 'filled' | 'failed') => text && logCase({ said: text, rules: 'miss', field: key, ai, her: null }, d.slots.lender);
  if (tries >= LLM_AFTER_TRIES && fx?.llmExtract && text) {
    try {
      // Her whole story plus this answer, so "वही जो पहले बताया" can be read too; only this field is used.
      const context = [storyOf(d), text].filter(Boolean).join('\n');
      const got = guardSlots(await fx.llmExtract(context), context, now(fx));
      if (applyAnswer(d, key, got)) {
        logAssist(d, fx, [key]);
        miss('filled');
        return nextStep(d);
      }
    } catch {
      /* rules stand */
    }
  }
  miss('failed');
  if (tries >= (SKIP_AFTER[key] ?? SKIP_TRIES)) {
    d.skipped[key] = true;
    return nextStep(d);
  }
  return reask(id, NOT_UNDERSTOOD);
}

const NOT_A_NAME = new Set(
  ['नहीं', 'नही', 'ना', 'न', 'nahi', 'nahin', 'nai', 'no', 'not', 'गलत', 'ग़लत', 'galat', 'wrong', 'सही', 'sahi', 'है', 'hai', 'जी',
    'ji', 'नाम', 'naam', 'name', 'कंपनी', 'company', 'वो', 'यह', 'ये', 'था', 'थी', 'तो', 'बल्कि', 'balki', 'हम्म', 'हम', 'hmm', 'hm',
    'उम्म', 'umm', 'अच्छा', 'accha', 'जो', 'jo', 'ना', 'पता', 'pata', 'याद', 'yaad'].map(normalizeHi),
);

/** Lender name in a reply such as "नहीं, उजाला फाइनेंस" or "उजाला"; undefined if it holds no name. */
export function lenderFromReply(text: string, n: Date): string | undefined {
  const found = findLender(text);
  if (found) return found;
  const words = text.split(/[\s,।.!?]+/).filter((w) => w && !NOT_A_NAME.has(normalizeHi(w)));
  if (!words.length) return undefined;
  return answerForSlot('lender', words.join(' '), { now: n }).lender;
}

/** The rules' keyword scan: her description plus later answers, minus anything she corrected. */
function transcriptOf(d: ComplaintData): string {
  return [d.desc, ...d.answers.map((a) => a.text)].filter(Boolean).join('\n');
}

type EditField = RequiredSlot;
const has = (t: string, words: string[]) => words.some((w) => t.includes(normalizeHi(w)));
const LENDER_WORDS = ['कंपनी', 'नाम', 'फाइनेंस', 'फ़ाइनेंस', 'फायनेंस', 'finance', 'company', 'बैंक', 'bank', 'lender'];
const TIME_WORDS = ['दिन', 'समय', 'बजे', 'तारीख', 'time', 'टाइम', 'वक्त', 'वक़्त', 'date', 'डेट', 'कब', 'सुबह', 'रात', 'शाम', 'दोपहर'];
const SAID_STRONG = ['क्या कहा', 'कहा', 'बोला', 'बोले', 'धमकी', 'said'];
const FAMILY_WORDS = ['भाई', 'घर', 'पड़ोस', 'पडोस', 'परिवार', 'बहन', 'पति', 'रिश्तेदार', 'family', 'बेटा', 'बेटी', 'सास', 'ससुर'];
const SAID_WEAK = ['बात', 'बोल'];

/** Which field she wants to change. */
export function detectField(text: string): EditField | null {
  const t = normalizeHi(text);
  if (has(t, LENDER_WORDS)) return 'lender';
  if (has(t, TIME_WORDS)) return 'datetime';
  if (has(t, SAID_STRONG)) return 'agentSaid';
  if (has(t, FAMILY_WORDS)) return 'familyContacted';
  if (has(t, SAID_WEAK)) return 'agentSaid';
  return null;
}

/** New value for the field, if the edit answer already carries one. Returns true if applied. */
function applyEditValue(d: ComplaintData, field: EditField, text: string, n: Date): boolean {
  const s = d.slots;
  switch (field) {
    case 'lender': {
      const l = findLender(text);
      if (!l) return false;
      s.lender = l;
      d.lenderConfirmed = false;
      return true;
    }
    case 'datetime': {
      const dt = parseDateTime(text, { now: n, mode: 'past' });
      if (!dt || (dt.hour === undefined && !dt.date)) return false;
      s.datetime = mergeDateTime(s.datetime, dt);
      return true;
    }
    case 'agentSaid': {
      if (!/(?:कहा|बोला|बोले|बोली|धमकी\s+दी)\s+(?:कि|की)\s+\S/.test(text)) return false;
      const ex = extractSlots(text, { now: n });
      if (!ex.agentSaid) return false;
      s.agentSaid = ex.agentSaid;
      return true;
    }
    case 'familyContacted': {
      // "भाई वाली बात गलत है" names the field, it is not a new value.
      if (/गलत|ग़लत|galat|wrong/i.test(text)) return false;
      const ex = extractSlots(text, { now: n });
      if (ex.familyContacted === undefined) return false;
      s.familyContacted = ex.familyContacted;
      s.familyEvidence = ex.familyEvidence;
      return true;
    }
  }
  return false;
}

/** The field named in any alternative, with that alternative's text. */
function fieldIn(input: Input): { field: EditField | null; text: string } {
  for (const a of input.alts) {
    const field = detectField(a.transcript);
    if (field) return { field, text: a.transcript };
  }
  return { field: null, text: input.text };
}

const NO_WORDS = /^(?:\s*(?:नहीं|नही|ना|nahi|nahin|no|जी|गलत|ग़लत|galat|wrong)[\s,।.!]*)+/i;
/** More than a bare "नहीं": she also said what is wrong. */
function hasCorrection(text: string): boolean {
  const rest = text.replace(NO_WORDS, '').trim();
  return rest.length > 0 && hasSubstance(rest);
}

/** Put the LLM's corrected fields in the draft; her old words for those fields stop counting. */
function applyCorrection(d: ComplaintData, got: Partial<Slots>): string[] {
  const used: string[] = [];
  const s = d.slots;
  if (got.lender) {
    s.lender = got.lender;
    d.lenderConfirmed = true; // confirmed with the whole read-back
    used.push('lender');
  }
  if (got.datetime) {
    s.datetime = mergeDateTime(s.datetime, got.datetime);
    used.push('datetime');
  }
  if (got.agentSaid) {
    s.agentSaid = got.agentSaid;
    s.agentSaidQuoted = false;
    d.desc = '';
    used.push('agentSaid');
  }
  if (got.familyContacted !== undefined) {
    s.familyContacted = got.familyContacted;
    s.familyEvidence = got.familyEvidence;
    d.desc = '';
    used.push('familyContacted');
  }
  for (const f of used) d.answers = d.answers.filter((a) => a.slot !== f);
  return used;
}

function clearField(d: ComplaintData, field: EditField): void {
  const s = d.slots;
  if (field === 'lender') {
    s.lender = undefined;
    d.lenderConfirmed = false;
  } else if (field === 'datetime') s.datetime = undefined;
  else if (field === 'agentSaid') s.agentSaid = undefined;
  else {
    s.familyContacted = undefined;
    s.familyEvidence = undefined;
  }
}

const parseAnyDate = (alts: Alternative[], n: Date) =>
  alts.some((a) => answerForSlot('datetime', a.transcript, { now: n }).datetime);

// ---------- states ----------

/** Answer to the question for one field (all alternatives tried), then extraction on the answer too. */
function slotState(slot: RequiredSlot): StateDef<ComplaintData> {
  const id = `ask-${slot}`;
  return {
    say: (d) => (slot === 'datetime' ? datetimeQuestion(d.slots.datetime) : QUESTIONS[slot]),
    expect: 'slot',
    long: slot === 'agentSaid',
    onInput: async (d, input, fx) => {
      const n = now(fx);
      // "याद नहीं" for the day or time: accept it and move on, never loop.
      if (slot === 'datetime' && input.alts.some((a) => saysDontKnow(a.transcript)) && !parseAnyDate(input.alts, n)) {
        d.skipped.datetime = true;
        return nextStep(d);
      }
      const ans =
        slot === 'lender'
          ? bestOf(input.alts, (t) => ({ lender: lenderFromReply(t, n) }))
          : bestOf(input.alts, (t) => answerForSlot(slot, t, { now: n }));
      const progressed = applyAnswer(d, slot, ans);
      fillMissing(d, bestOf(input.alts, (t) => extractSlots(t, { now: n })));
      if (!progressed) return nonAnswer(d, slot, id, fx, input.text);
      d.answers.push({ slot, text: input.text });
      logHer(d, fx, 'answer', input.text);
      return nextStep(d);
    },
    onUnclear: retry,
    onSilence: 'repeat',
    onNo: null,
  };
}

/** Put the answer for `slot` into the slots. false if it carried nothing for that field. */
function applyAnswer(d: ComplaintData, slot: RequiredSlot, ans: Partial<Slots>): boolean {
  const s = d.slots;
  switch (slot) {
    case 'lender':
      if (!ans.lender) return false;
      s.lender = ans.lender;
      d.lenderConfirmed = false;
      return true;
    case 'datetime': {
      if (!ans.datetime) return false;
      const before = s.datetime;
      s.datetime = mergeDateTime(s.datetime, ans.datetime);
      return JSON.stringify(before) !== JSON.stringify(s.datetime);
    }
    case 'agentSaid':
      if (!ans.agentSaid) return false;
      s.agentSaid = ans.agentSaid;
      return true;
    case 'familyContacted':
      if (ans.familyContacted === undefined) return false;
      s.familyContacted = ans.familyContacted;
      s.familyEvidence = ans.familyEvidence;
      return true;
  }
  return false;
}

/** First thing she says: the router picks the module before any field is filled. */
async function describe(d: ComplaintData, input: Input, fx: Effects): Promise<Step> {
  // "मुझे शिकायत नहीं दर्ज करवानी": nothing to take. (Taking back a filed one says "वापस" or names it.)
  if (wantsToStop(input.text) && !WITHDRAW_WORD.test(input.text) && !findComplaint(input.text, loadStore().complaints)) {
    return { to: 'notStarted' };
  }
  const target = updateTarget(input.text);
  if (target) {
    d.update = { ref: target.ref, text: input.text.trim() };
    return { to: 'isUpdate' };
  }
  // "मेरी शिकायत का क्या हुआ?" on the home screen: a question about her complaints, answered by the rules.
  if (loadStore().complaints.length && COMPLAINT_WORD.test(input.text) && QUESTION_WORD.test(input.text)) {
    const a = answerQuestion(input.text, loadStore(), now(fx));
    if (a !== 'यह मेरे पास नहीं है।') {
      d.answerLine = a;
      return { to: 'answered' };
    }
  }
  // Fallback 1: the rules could not tell whether this is new, a change, a withdrawal or a question.
  if (fx.llmIntent && intentUnclear(input.text, extractSlots(input.text, { now: now(fx) }))) {
    try {
      const list = loadStore().complaints;
      const r = await fx.llmIntent(input.text, briefs(list));
      // Only one of her own complaints can be changed, whatever the model says.
      if (r && (r.intent === 'update' || r.intent === 'withdraw') && r.ref && list.some((c) => c.ref === r.ref)) {
        d.update = { ref: r.ref, text: input.text.trim(), ...(r.intent === 'withdraw' ? { hint: 'withdraw' as const } : {}) };
        logAssist(d, fx, ['शिकायत में बदलाव की पहचान']);
        return { to: 'isUpdate' };
      }
      if (r?.intent === 'question') {
        const a = answerQuestion(input.text, loadStore(), now(fx));
        if (a !== 'यह मेरे पास नहीं है।') {
          d.answerLine = a;
          return { to: 'answered' };
        }
      }
    } catch {
      /* rules stand */
    }
  }
  return describeNew(d, input, fx);
}

async function describeNew(d: ComplaintData, input: Input, fx: Effects): Promise<Step> {
  const r = routeComplaint(input.alts);
  if (r.kind === 'vague' && d.vagueTries < 1) {
    d.vagueTries++;
    d.greet = false;
    return { to: 'greeting', prefix: VAGUE_PREFIX };
  }
  if (r.kind === 'unknown') {
    logCase({ said: input.text, rules: 'miss', field: 'topic', ai: 'failed', her: null });
    d.pending = input.text;
    return { to: 'whichTopic' };
  }
  if (r.kind === 'module' && r.module.id !== 'loan-recovery') {
    d.pending = input.text;
    d.moduleId = r.module.id;
    return { to: 'confirmModule' };
  }
  return describeLoan(d, input, fx);
}

function saveRouted(d: ComplaintData, fx: Effects): Step {
  const n = now(fx);
  const m = moduleById(d.moduleId ?? 'general');
  const rec: RoutedRecord = {
    ref: nextRecordRef(n),
    createdAt: n.toISOString(),
    moduleId: m.id,
    text: d.pending,
    routeHi: m.route[0]?.hi ?? '',
    status: 'सहेजी गई',
  };
  saveRecord(rec);
  d.record = rec;
  return { to: 'routedSaved' };
}

async function describeLoan(d: ComplaintData, input: Input, fx: Effects): Promise<Step> {
  const n = now(fx);
  d.desc = input.text;
  logHer(d, fx, 'statement', input.text);
  d.slots = bestOf(input.alts, (t) => extractSlots(t, { now: n }));
  await fillGaps(d, input.text, fx);
  return nextStep(d);
}

// ---------- rule 2: is it a threat? ----------

export const THREAT_QUESTION = (quote: string) => `आपने बताया: "${quote}"। क्या एजेंट ने आपको धमकी दी थी?`;

/**
 * The threat pipeline, run just before the read-back. A strong phrase decides by itself. Otherwise the LLM
 * (if a key is set) says whether it is worth asking her; only her "हाँ" can then record a threat. Without
 * the LLM, a weak word is asked and a sentence with no listed word is left alone.
 */
async function judgeThreat(d: ComplaintData, fx: Effects): Promise<'ask' | 'done'> {
  const text = [d.slots.agentSaid, transcriptOf(d)].filter(Boolean).join('\n');
  if (d.threat?.text === text) return d.threat.verdict ? 'done' : 'ask';
  const scan = scanThreat(text);
  if (scan.level === 'strong') {
    d.threat = { text, verdict: { verdict: 'yes', quote: scan.clause! } };
    return 'done';
  }
  let ai: Awaited<ReturnType<NonNullable<Effects['llmThreat']>>> = null;
  try {
    ai = (await fx.llmThreat?.(storyOf(d) || text)) ?? null;
  } catch {
    /* rules stand */
  }
  const backed = ai?.quote && saidBy(ai.quote, text, 0.8) ? ai.quote : undefined;
  if (ai) logAssist(d, fx, ['धमकी की जाँच']);
  const doubtful = ai ? ai.threat !== 'no' : scan.level === 'weak';
  const quote = backed ?? scan.clause ?? d.slots.agentSaid;
  if (!doubtful || !quote) {
    d.threat = { text, verdict: { verdict: 'no' } };
    if (scan.level === 'weak') logCase({ said: scan.clause!, rules: 'weak', ai: ai?.threat ?? 'off', her: null }, d.slots.lender);
    return 'done';
  }
  d.threat = { text, ask: { quote, rules: scan.level, ai: ai?.threat ?? 'off' } };
  return 'ask';
}

function answerThreat(d: ComplaintData, verdict: 'yes' | 'no' | 'unsure'): Step {
  const t = d.threat!;
  logCase({ said: t.ask!.quote, rules: t.ask!.rules, ai: t.ask!.ai, her: verdict }, d.slots.lender);
  t.verdict = { verdict, quote: t.ask!.quote };
  return { to: 'readBack' };
}

export const complaintFlow: FlowDef<ComplaintData, ComplaintOpts> = {
  name: 'complaint',
  initial: 'greeting',
  init: (opts) => ({
    greet: opts?.greet ?? true,
    slots: {},
    lenderConfirmed: false,
    skipped: {},
    tries: {},
    desc: '',
    answers: [],
    rules: [],
    editTries: 0,
    pending: '',
    vagueTries: 0,
    log: [],
    askedFamilyWho: false,
  }),
  states: {
    greeting: {
      say: (d) => (d.greet ? GREETING : GREETING_AGAIN),
      expect: 'free',
      long: true,
      onInput: describe,
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    // ---- an update to a complaint she already filed: appended to it, never a new record ----
    isUpdate: {
      say: (d) => {
        const c = loadStore().complaints.find((x) => x.ref === d.update?.ref);
        return `${UPDATE_PREFIX} ${amendReadBack(c, d.update?.text ?? '', d.update?.hint)}`;
      },
      expect: 'yesno',
      onInput: async (d, _input, fx) => {
        const c = loadStore().complaints.find((x) => x.ref === d.update?.ref);
        if (!c || !d.update) return { to: 'greeting' };
        const updated = await amendComplaint(c, d.update.text, now(fx), d.update.hint);
        saveComplaint(updated);
        d.update.line = amendSavedLine(updated.amendments!.at(-1)!.kind);
        fx.showLetter(updated);
        return { to: 'updated' };
      },
      // Not about the old complaint: treat what she said as a new one.
      onNo: (d, _input, fx) => {
        const text = d.update?.text ?? '';
        d.update = undefined;
        return describeNew(d, { text, alts: [{ transcript: text, confidence: 1 }] }, fx);
      },
      onUnclear: unclearYesNo('isUpdate'),
      onSilence: 'repeat',
    },

    answered: {
      say: (d) => d.answerLine ?? '',
      expect: 'none',
      onInput: () => ({ end: true }),
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    updated: {
      say: (d) => d.update?.line ?? SAVED_LINE,
      expect: 'none',
      onInput: () => ({ end: true }),
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    // ---- routing to a module ----
    confirmModule: {
      say: (d) => `यह ${moduleById(d.moduleId ?? 'general').titleHi} की शिकायत लगती है, सही?`,
      expect: 'yesno',
      onInput: (d, _input, fx) => saveRouted(d, fx),
      onNo: () => ({ to: 'whichTopic' }),
      onUnclear: unclearYesNo('confirmModule'),
      onSilence: 'repeat',
    },

    whichTopic: {
      say: () => TOPIC_QUESTION,
      expect: 'free',
      onInput: (d, input, fx) => {
        const m = routeTopicAnswer(input.alts);
        if (m?.id === 'loan-recovery') return { to: 'loanAgain' };
        d.moduleId = m?.id ?? 'general';
        if (!d.pending) d.pending = input.text;
        return saveRouted(d, fx);
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    loanAgain: {
      say: () => LOAN_AGAIN,
      expect: 'free',
      long: true,
      onInput: describeLoan,
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    routedSaved: {
      say: (d) => routedLine(moduleById(d.record?.moduleId ?? 'general'), d.record?.ref ?? ''),
      expect: 'none',
      onInput: () => ({ end: true }),
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    familyWho: {
      say: () => FAMILY_WHO,
      expect: 'slot',
      onInput: (d, input, fx) => {
        // A half answer ("हां उन्होंने क") is asked again; the typing box appears after three tries.
        const said = input.text.trim();
        const half =
          !hasSubstance(said) &&
          !saysDontKnow(said) &&
          answerForSlot('familyContacted', said, { now: now(fx) }).familyContacted !== false &&
          !input.alts.some((a) => findFamily(a.transcript));
        if (half) d.halfFamily = (d.halfFamily ?? 0) + 1;
        if (half && d.halfFamily! < 5) return reask('familyWho', NOT_UNDERSTOOD);
        d.askedFamilyWho = true;
        const s = d.slots;
        const t = input.text.trim();
        const fam = bestOf(input.alts, (x) => {
          const f = findFamily(x);
          return f ? { familyEvidence: f.evidence, contacted: f.contacted } : {};
        });
        if (answerForSlot('familyContacted', t, { now: now(fx) }).familyContacted === false) s.familyContacted = false;
        else if (fam.familyEvidence) s.familyEvidence = fam.familyEvidence;
        else if (hasSubstance(t) && !saysDontKnow(t)) s.familyEvidence = t; // her own words, as said
        logHer(d, fx, 'answer', t);
        return nextStep(d);
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    'ask-lender': slotState('lender'),
    'ask-datetime': slotState('datetime'),
    'ask-agentSaid': slotState('agentSaid'),
    'ask-familyContacted': slotState('familyContacted'),

    askPeriod: {
      say: () => PERIOD_QUESTION,
      expect: 'period',
      onInput: (d, input, fx) => {
        const dt = d.slots.datetime;
        if (dt) {
          // "रात 11 बजे" may also correct the hour.
          const again = parseDateTime(input.text, { now: now(fx), mode: 'past' });
          const withHour = again && again.hour !== undefined && again.ampmKnown ? mergeDateTime(dt, again) : undefined;
          d.slots.datetime = withHour ?? applyPeriod(dt, input.period!);
        }
        return nextStep(d);
      },
      onUnclear: (d, input) => (input ? skipOrReask(d, 'period', 'askPeriod') : 'retry'),
      onSilence: 'repeat',
      onNo: null,
    },

    confirmLender: {
      say: (d) => `${d.slots.lender}, सही?`,
      expect: 'yesno',
      onInput: (d) => {
        d.lenderConfirmed = true;
        return nextStep(d);
      },
      onNo: (d, input, fx) => {
        const n = now(fx);
        const name = bestOf(input.alts, (t) => ({ lender: lenderFromReply(t, n) })).lender;
        if (name) {
          d.slots.lender = name;
          return { to: 'confirmLender' };
        }
        return { to: 'fixLender' };
      },
      onUnclear: (d, input) => {
        if (!input) return 'retry';
        // She just said another name ("उजाला फाइनेंस"): take it as the correction.
        const name = bestOf(input.alts, (t) => ({ lender: findLender(t) })).lender;
        if (name && name !== d.slots.lender) {
          d.slots.lender = name;
          return { to: 'confirmLender' };
        }
        return reask('confirmLender', YESNO_HINT);
      },
      onSilence: 'repeat',
    },

    fixLender: {
      say: () => LENDER_AGAIN,
      expect: 'slot',
      onInput: (d, input, fx) => {
        const n = now(fx);
        const name = bestOf(input.alts, (t) => ({ lender: lenderFromReply(t, n) })).lender;
        if (!name) return nonAnswer(d, 'lender', 'fixLender');
        d.slots.lender = name;
        return { to: 'confirmLender' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    readBack: {
      say: () => null,
      expect: 'none',
      onInput: async (d, _input, fx) => {
        if ((await judgeThreat(d, fx)) === 'ask') return { to: 'askThreat' };
        d.rules = checkRules({ ...d.slots, transcript: transcriptOf(d), threat: d.threat!.verdict });
        return { to: 'confirm' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    askThreat: {
      say: (d) => THREAT_QUESTION(d.threat!.ask!.quote),
      expect: 'yesno',
      onInput: (d, input, fx) => {
        logHer(d, fx, 'answer', `${input.text || 'हाँ'} (धमकी के सवाल पर)`);
        return answerThreat(d, 'yes');
      },
      onNo: (d, input, fx) => {
        logHer(d, fx, 'answer', `${input.text || 'नहीं'} (धमकी के सवाल पर)`);
        return answerThreat(d, 'no');
      },
      // "पता नहीं" twice: record rule 2 as unsure and move on.
      onUnclear: (d, input) => {
        if (!input) return 'retry';
        const t = d.threat!;
        t.tries = (t.tries ?? 0) + 1;
        return t.tries >= SKIP_TRIES ? answerThreat(d, 'unsure') : reask('askThreat', YESNO_HINT);
      },
      onSilence: 'repeat',
    },

    confirm: {
      say: (d) => readBackText(d.slots, d.rules),
      expect: 'yesno',
      // Sending needs her one-time consent to the identity and loan check; saving a record does not.
      onInput: (d, input, fx) => {
        d.log.push({ at: fx.now().toISOString(), who: 'gawah', kind: 'readback', text: readBackText(d.slots, d.rules) });
        logHer(d, fx, 'confirm', input.text || 'हाँ');
        return brokenRules(d.rules).length && getConsent() !== true ? { to: 'consent' } : { to: 'file' };
      },
      onNo: (d, input, fx) => {
        d.editTries = 0;
        // No rule broken: "फिर भी रिकॉर्ड सहेज दूँ?" -> a plain no means do not save; "नहीं, समय गलत है" still edits.
        if (!brokenRules(d.rules).length) {
          if (!fieldIn(input).field) return { to: 'notSaved' };
          return complaintFlow.states.editWhich.onInput(d, input, fx);
        }
        // "नहीं, समय 7 बजे था" / "नहीं, आपने पड़ोसी वाली बात छोड़ दी": the correction is already here.
        if (hasCorrection(input.text)) return complaintFlow.states.editWhich.onInput(d, input, fx);
        return { to: 'editWhich' };
      },
      onUnclear: unclearYesNo('confirm'),
      onSilence: 'repeat',
    },

    editWhich: {
      say: (d) => (d.editTries ? `${EDIT_QUESTION} ${EDIT_OPTIONS}` : EDIT_QUESTION),
      expect: 'free',
      onInput: async (d, input, fx) => {
        const n = now(fx);
        const { field, text } = fieldIn(input);
        if (!field) {
          // "कुछ नहीं" / "सब सही है" / "हाँ": nothing to change, ask again whether to send.
          if (/कुछ\s*नहीं|सब\s*सही|kuch\s*nahi/i.test(input.text) || parseYesNo(input.alts) === 'yes') return { to: 'confirm' };
          // Fallback 3: the rules could not place her correction; one LLM read of story + draft + correction.
          if (fx.llmCorrect && hasCorrection(input.text)) {
            const story = storyOf(d);
            try {
              const got = guardSlots(await fx.llmCorrect(story, d.slots, input.text), `${story} ${input.text}`, n);
              const used = applyCorrection(d, got);
              if (used.length) {
                logHer(d, fx, 'answer', input.text);
                logAssist(d, fx, used);
                logCase({ said: input.text, rules: 'miss', field: 'correction', ai: 'filled', her: null }, d.slots.lender);
                return { to: 'readBack' };
              }
            } catch {
              /* rules stand */
            }
          }
          logCase({ said: input.text, rules: 'miss', field: 'correction', ai: 'failed', her: null }, d.slots.lender);
          d.editTries++;
          return d.editTries >= 3 ? { to: 'confirm' } : { to: 'editWhich', prefix: NOT_UNDERSTOOD };
        }
        d.skipped[field] = false;
        d.tries[field] = 0;
        if (field === 'datetime') {
          d.skipped.period = false;
          d.tries.period = 0;
        }
        // Her old words about this field no longer count for the rules.
        d.answers = d.answers.filter((a) => a.slot !== field);
        // Her first description mixes every field; once she corrects the agent's words or family contact,
        // it no longer counts for the rules' keyword scan (the slots still hold what she has not changed).
        if (field === 'agentSaid' || field === 'familyContacted') d.desc = '';
        if (!applyEditValue(d, field, text, n)) clearField(d, field);
        else d.answers.push({ slot: field, text });
        return nextStep(d);
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    notSaved: {
      say: () => NOT_SAVED_LINE,
      expect: 'none',
      onInput: () => ({ end: true }),
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    ...consentStates<ComplaintData>(),

    file: {
      say: () => null,
      expect: 'none',
      onInput: async (d, _input, fx) => {
        const n = now(fx);
        const chain = await buildChain(d.log);
        const sent = brokenRules(d.rules).length > 0;
        const v = sent
          ? verify({
              slots: d.slots,
              rules: d.rules,
              source: 'spoken',
              consent: getConsent() === true,
              confirmed: true,
              others: loadStore().complaints,
            })
          : undefined;
        const c = buildComplaint({
          slots: { ...d.slots },
          rules: d.rules,
          now: n,
          seq: nextSeq(n),
          source: 'spoken',
          status: !sent ? 'सहेजी गई' : v!.tier === 3 ? 'रोकी गई (जाँच बाकी)' : 'भेजी गई (डेमो)',
          ...(v ? { verification: v } : {}),
          chain,
          seal: sealOf(chain),
        });
        saveComplaint(c);
        d.complaint = c;
        fx.showLetter(c);
        return { to: 'filed' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    filed: {
      say: (d) => (d.complaint?.verification ? filedLine(d.complaint.verification) : SAVED_LINE),
      expect: 'none',
      onInput: () => ({ end: true }),
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
  },
};

// Stopping: she said she does not want to file. Added to every listening state, before anything is saved.
complaintFlow.states = withStop({
  ...complaintFlow.states,
  stopped: {
    say: () => STOPPED_LINE,
    expect: 'none',
    onInput: () => ({ end: true }),
    onUnclear: retry,
    onSilence: 'repeat',
    onNo: null,
  },
  notStarted: {
    say: () => NOT_STARTED_LINE,
    expect: 'none',
    onInput: () => ({ end: true }),
    onUnclear: retry,
    onSilence: 'repeat',
    onNo: null,
  },
});
