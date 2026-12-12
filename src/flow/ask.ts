// पूछिए: she asks a question by voice; Gawah answers only from saved data. React-free.
// Not understood: a short spoken menu of the common questions, answered by number or a word.
import { answerQuestion, loadStore } from '../store';
import { normalizeHi, parseNumber, tokenize } from '../parse/numbers';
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

export type AskData = { answer: string; menuTries: number };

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

export const askFlow: FlowDef<AskData, void> = {
  name: 'ask',
  initial: 'ask',
  init: () => ({ answer: '', menuTries: 0 }),
  states: {
    ask: {
      say: () => ASK_PROMPT,
      expect: 'free',
      onInput: (d, input) => {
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
