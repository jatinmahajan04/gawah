// पूछिए: she asks a question by voice; Gawah answers only from saved data. React-free.
// Not understood: a short spoken menu of the common questions, answered by number or a word.
import { answerQuestion, findComplaint, loadStore, saveComplaint } from '../store';
import { normalizeHi, parseNumber, tokenize } from '../parse/numbers';
import { hasSubstance, saysDontKnow } from '../parse/slots';
import { amendComplaint, amendSavedLine, atLeast, classifyAmendment } from '../amend';
import type { AmendKind } from '../types';
import type { Complaint } from '../types';
import type { FlowDef, Input } from './types';
import { retry } from './runner';

export const ASK_PROMPT = 'पूछिए, क्या जानना है?';
const DONT_HAVE = 'यह मेरे पास नहीं है।';

/** The common questions, in menu order, with the words that pick each one. */
export const MENU: { label: string; question: string; words: string[] }[] = [
  { label: 'कितनी शिकायतें भेजी हैं', question: 'कितनी शिकायतें भेजी हैं?', words: ['कितनी', 'गिनती', 'kitni', 'पहला', 'पहली'] },
  { label: 'आख़िरी शिकायत का क्या हुआ', question: 'मेरी शिकायत का क्या हुआ?', words: ['आख़िरी', 'आखिरी', 'स्टेटस', 'हुआ', 'दूसरा', 'दूसरी'] },
  { label: 'आपने क्या वादा किया था', question: 'मैंने क्या वादा किया था?', words: ['वादा', 'वायदा', 'vaada', 'तीसरा', 'तीसरी'] },
];
const ORDINAL = ['एक', 'दो', 'तीन'];
export const MENU_LINE = `${DONT_HAVE} मैं ये बता सकता हूँ: ${MENU.map((m, i) => `${ORDINAL[i]}, ${m.label}`).join('। ')}। कौन सा नंबर?`;

export type AskData = {
  answer: string;
  menuTries: number;
  /** Changing a filed complaint: which one, and what she wants to add. */
  ref?: string;
  amendText?: string;
};
export type AskOpts = { amendRef?: string } | undefined;

// "शिकायत में कुछ जोड़ना है", "शिकायत वापस लेनी है", "कुछ बदलना है"
const AMEND = ['जोड़', 'जोड', 'बदल', 'वापस ले', 'वापस लेन', 'हटा', 'रद्द', 'कैंसल', 'cancel', 'withdraw', 'change', 'add', 'और बताना', 'बताना भूल', 'wapas']
  .map(normalizeHi);
export function wantsAmend(text: string): boolean {
  const t = ` ${normalizeHi(text)} `;
  return AMEND.some((w) => t.includes(` ${w}`)) || classifyAmendment(text) === 'withdraw';
}

export const AMEND_PICK = 'किस शिकायत में? कंपनी का नाम बताइए, या कहिए पहली, दूसरी।';
export const AMEND_WHAT = 'क्या बदलना या जोड़ना है? आराम से बताइए।';
const NO_COMPLAINT = 'अभी कोई शिकायत दर्ज नहीं है, जिसमें कुछ जोड़ा जा सके।';

const complaintByRef = (ref?: string): Complaint | undefined => loadStore().complaints.find((c) => c.ref === ref);
const nameFor = (c?: Complaint) => (c?.slots?.lender ? `${c.slots.lender} वाली शिकायत` : 'आपकी शिकायत');

export function amendReadBack(c: Complaint | undefined, text: string, hint?: AmendKind): string {
  const kind = atLeast(classifyAmendment(text), hint);
  if (kind === 'withdraw') return `${nameFor(c)} वापस लेने की बात दर्ज कर दूँ? आपकी पहली बात भी RBI के पास रहेगी।`;
  return `${nameFor(c)} में यह जोड़ दूँ: "${text.trim()}"? आपकी पहली बात वैसी ही रहेगी।`;
}

/** After she asked to change a complaint: pick it (if she has several), then ask what, unless she already said. */
function startAmend(d: AskData, text: string): { to: string } {
  const list = loadStore().complaints;
  if (!list.length) {
    d.answer = NO_COMPLAINT;
    return { to: 'answer' };
  }
  const picked = findComplaint(text, list) ?? (list.length === 1 ? list[0] : null);
  if (classifyAmendment(text) === 'withdraw') d.amendText = text;
  if (!picked) return { to: 'amendPick' };
  d.ref = picked.ref;
  return d.amendText ? { to: 'amendRead' } : { to: 'amendWhat' };
}

function answerFor(input: Input): string {
  const data = loadStore();
  // Try every alternative; the first one the answerer understands wins.
  const answers = input.alts.map((a) => answerQuestion(a.transcript, data));
  return answers.find((a) => a !== DONT_HAVE) ?? DONT_HAVE;
}

/** "दो", "2", "दूसरा", or a word from the item ("वादा"). */
export function pickMenu(text: string): number | null {
  const n = parseNumber(text);
  if (n !== null && Number.isInteger(n) && n >= 1 && n <= MENU.length) return n - 1;
  const words = tokenize(text).map((t) => t.norm);
  const i = MENU.findIndex((m) => m.words.some((w) => words.includes(normalizeHi(w))));
  return i >= 0 ? i : null;
}

export const askFlow: FlowDef<AskData, AskOpts> = {
  name: 'ask',
  initial: 'ask',
  init: (opts) => ({ answer: '', menuTries: 0, ...(opts?.amendRef ? { ref: opts.amendRef } : {}) }),
  states: {
    ask: {
      say: () => ASK_PROMPT,
      expect: 'free',
      onInput: (d, input) => {
        if (wantsAmend(input.text)) return startAmend(d, input.text);
        d.answer = answerFor(input);
        return d.answer === DONT_HAVE ? { to: 'menu' } : { to: 'answer' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
    menu: {
      say: () => MENU_LINE,
      expect: 'free',
      onInput: (d, input) => {
        const i = input.alts.map((a) => pickMenu(a.transcript)).find((x) => x !== null);
        if (i !== undefined && i !== null) {
          d.answer = answerQuestion(MENU[i].question, loadStore());
          return { to: 'answer' };
        }
        // A full question here is fine too.
        const direct = answerFor(input);
        if (direct !== DONT_HAVE) {
          d.answer = direct;
          return { to: 'answer' };
        }
        d.answer = DONT_HAVE;
        return ++d.menuTries >= 2 ? { to: 'answer' } : { to: 'menu' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
    amendPick: {
      say: () => AMEND_PICK,
      expect: 'free',
      onInput: (d, input) => {
        const list = loadStore().complaints;
        const picked = input.alts.map((a) => findComplaint(a.transcript, list)).find(Boolean);
        if (!picked) return { to: 'amendPick', again: true };
        d.ref = picked.ref;
        return d.amendText ? { to: 'amendRead' } : { to: 'amendWhat' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
    amendWhat: {
      say: () => AMEND_WHAT,
      expect: 'free',
      long: true,
      onInput: (d, input) => {
        const t = input.text.trim();
        if (!t || !hasSubstance(t) || saysDontKnow(t)) return { to: 'amendWhat', again: true };
        d.amendText = t;
        return { to: 'amendRead' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
    amendRead: {
      say: (d) => amendReadBack(complaintByRef(d.ref), d.amendText ?? ''),
      expect: 'yesno',
      onInput: () => ({ to: 'amendSave' }),
      onNo: (d) => {
        d.amendText = undefined;
        return { to: 'amendWhat', prefix: 'ठीक है।' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
    },
    amendSave: {
      say: () => null,
      expect: 'none',
      onInput: async (d, _input, fx) => {
        const c = complaintByRef(d.ref);
        if (!c || !d.amendText) {
          d.answer = NO_COMPLAINT;
          return { to: 'answer' };
        }
        const updated = await amendComplaint(c, d.amendText, fx.now());
        saveComplaint(updated);
        d.answer = amendSavedLine(updated.amendments!.at(-1)!.kind);
        fx.showLetter(updated);
        return { to: 'answer' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
    answer: {
      say: (d) => d.answer,
      expect: 'none',
      onInput: () => ({ end: true }),
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },
  },
};

/** Same states, starting at "क्या बदलना या जोड़ना है?" for the complaint opened on screen. */
export const amendFlow: FlowDef<AskData, AskOpts> = { ...askFlow, initial: 'amendWhat' };
