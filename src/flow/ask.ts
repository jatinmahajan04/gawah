// पूछिए: she asks a question by voice; Gawah answers only from saved data. React-free.
import { answerQuestion, loadStore } from '../store';
import type { FlowDef } from './types';
import { retry } from './runner';

export const ASK_PROMPT = 'पूछिए, क्या जानना है?';
const DONT_HAVE = 'यह मेरे पास नहीं है।';

export type AskData = { answer: string };

export const askFlow: FlowDef<AskData, void> = {
  name: 'ask',
  initial: 'ask',
  init: () => ({ answer: '' }),
  states: {
    ask: {
      say: () => ASK_PROMPT,
      expect: 'free',
      onInput: (d, input) => {
        const data = loadStore();
        // Try every alternative; the first one the answerer understands wins.
        const answers = input.alts.map((a) => answerQuestion(a.transcript, data));
        d.answer = answers.find((a) => a !== DONT_HAVE) ?? answers[0] ?? DONT_HAVE;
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
