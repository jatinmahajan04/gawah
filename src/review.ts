// The safety gate between a reviewed sentence and the engine: a phrase is learned only if it cannot flag
// any of the innocent sentences below.
import { loadCases, type Case } from './cases';
import { loadLearned, saveLearned } from './learned';
import { hasPhrase } from './parse/slots';

export const SAFE_SENTENCES = [
  'मैं पुलिस के पास गई थी',
  'मैंने पुलिस को बताया',
  'एजेंट घर आकर प्यार से बात करके गया',
  'उसने धमकी नहीं दी',
  'किस्त की तारीख पूछी',
  'एजेंट ने फ़ोन करके पैसे मांगे',
  'मेरे घर चोरी हो गई',
  'नमस्ते, किस्त कब दोगे',
  'उन्होंने कहा कोई बात नहीं अगले हफ़्ते दे देना',
  'मेरी ज़मीन के कागज़ जमा हैं',
  'मैं किस्त भर दूंगी',
  'वो घर आए और चले गए',
];

/** Sentences she confirmed as a threat that the rules did not catch, newest first, one of each. */
export function toReview(cases: Case[] = loadCases()): Case[] {
  const seen = new Set<string>();
  return [...cases].reverse().filter((c) => {
    if (c.her !== 'yes' || c.rules === 'miss' || seen.has(c.said)) return false;
    seen.add(c.said);
    return !loadLearned().some((p) => hasPhrase(c.said, p));
  });
}

export type Verdict = { ok: true } | { ok: false; reason: string };

export function approve(phrase: string, sentence: string): Verdict {
  const p = phrase.trim();
  if (p.split(/\s+/).length < 2) return { ok: false, reason: 'Pick at least two words: one word is too broad.' };
  if (!hasPhrase(sentence, p)) return { ok: false, reason: 'Pick words that sit next to each other in the sentence.' };
  const wrong = SAFE_SENTENCES.find((s) => hasPhrase(s, p));
  if (wrong) return { ok: false, reason: `Rejected: it would also flag an innocent sentence, "${wrong}".` };
  if (!loadLearned().includes(p)) saveLearned([...loadLearned(), p]);
  return { ok: true };
}
