import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { loadCases } from '../cases';
import { complaintFlow } from './complaint';
import { FakeIO, play } from './testkit';
import type { ThreatOpinion } from '../llm';

const story = (what: string) => `कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने फ़ोन करके कहा कि ${what}`;
const rule2 = () => loadStore().complaints.at(-1)?.rules.find((r) => r.id === 2);

/** Plays a story, answering lender / family questions, and records every line Gawah says. */
async function run(what: string, answers: string[], ai?: ThreatOpinion | null) {
  const io = new FakeIO([story(what), ...answers]);
  let calls = 0;
  if (ai !== undefined) io.llmThreat = async () => (calls++, ai);
  await play(complaintFlow, {}, [], io);
  return { io, calls, asked: io.lines.some((l) => l.includes('धमकी दी थी?')) };
}

beforeEach(() => clearStore());

describe('rule 2 pipeline', () => {
  it('a strong phrase decides alone: no LLM call, no extra question', async () => {
    const r = await run('जान से मार देंगे', ['हाँ', 'नहीं', 'हाँ'], { threat: 'no' });
    expect(r.calls).toBe(0);
    expect(r.asked).toBe(false);
    expect(rule2()?.status).toBe('fail');
  });

  it('a weak word the LLM clears: not a threat, not asked, kept as a learning case', async () => {
    const r = await run('हम घर आकर आराम से समझाएंगे', ['हाँ', 'नहीं', 'हाँ'], { threat: 'no' });
    expect(r.calls).toBe(1);
    expect(r.asked).toBe(false);
    expect(rule2()?.status).toBe('pass');
    expect(loadCases()).toMatchObject([{ rules: 'weak', ai: 'no', her: null }]);
  });

  it('no listed word, LLM says threat: she is asked, and her हाँ records it', async () => {
    const r = await run('तेरी ज़मीन छीन लूंगा', ['हाँ', 'नहीं', 'हाँ', 'हाँ'], { threat: 'yes', quote: 'तेरी ज़मीन छीन लूंगा' });
    expect(r.asked).toBe(true);
    expect(rule2()).toMatchObject({ status: 'fail' });
    expect(loadCases()).toMatchObject([{ rules: 'none', ai: 'yes', her: 'yes' }]);
  });

  it('the LLM alone can never record a threat: her नहीं wins', async () => {
    const r = await run('तेरी ज़मीन छीन लूंगा', ['हाँ', 'नहीं', 'नहीं', 'हाँ'], { threat: 'yes', quote: 'तेरी ज़मीन छीन लूंगा' });
    expect(r.asked).toBe(true);
    expect(rule2()?.status).not.toBe('fail');
  });

  it('a quote she never said is not read back to her', async () => {
    const r = await run('तेरी ज़मीन छीन लूंगा', ['हाँ', 'नहीं', 'नहीं', 'हाँ'], { threat: 'yes', quote: 'गोली मार दूंगा आज रात' });
    expect(r.io.lines.join(' ')).not.toContain('गोली');
  });

  it('no LLM: a weak word is asked, never assumed', async () => {
    const r = await run('हम घर आएंगे', ['हाँ', 'नहीं', 'नहीं', 'हाँ']);
    expect(r.asked).toBe(true);
    expect(rule2()?.status).not.toBe('fail');
  });
});

describe('other sentences the rules cannot read are captured too', () => {
  it('an answer with no time in it is logged as a miss', async () => {
    await play(complaintFlow, {}, ['सवेरा फाइनेंस के एजेंट ने फ़ोन करके कहा कि जान से मार देंगे', 'हाँ', 'वो तो मालूम है न आपको']);
    expect(loadCases()).toContainEqual(expect.objectContaining({ rules: 'miss', field: 'datetime', ai: 'failed' }));
  });
});
