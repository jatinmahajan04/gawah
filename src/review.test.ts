import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from './store';
import { loadCases } from './cases';
import { loadLearned } from './learned';
import { approve, toReview } from './review';
import { scanThreat } from './parse/slots';
import { complaintFlow } from './flow/complaint';
import { FakeIO, play } from './flow/testkit';

const STORY = 'कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने फ़ोन करके कहा कि तेरी ज़मीन छीन लूंगा';
const SAID = 'तेरी ज़मीन छीन लूंगा';

beforeEach(() => clearStore());

async function file(answers: string[]) {
  const io = new FakeIO([STORY, ...answers]);
  io.llmThreat = async () => ({ threat: 'yes', quote: SAID });
  await play(complaintFlow, {}, [], io);
  return io.lines.some((l) => l.includes('धमकी दी थी?'));
}

describe('learning loop', () => {
  it('missed once, approved by a person, then caught by the rules with no question', async () => {
    expect(await file(['हाँ', 'नहीं', 'हाँ', 'हाँ'])).toBe(true);
    expect(toReview().map((c) => c.said)).toEqual([SAID]);
    expect(approve('ज़मीन छीन', SAID)).toEqual({ ok: true });
    expect(toReview()).toEqual([]);
    const before = loadCases().length;
    expect(await file(['हाँ', 'नहीं', 'हाँ'])).toBe(false);
    expect(loadCases()).toHaveLength(before);
    expect(loadStore().complaints.at(-1)?.rules.find((r) => r.id === 2)?.status).toBe('fail');
  });

  it('rejects a single word, words not in the sentence, and a phrase that flags an innocent sentence', () => {
    expect(approve('ज़मीन', SAID).ok).toBe(false);
    expect(approve('तेरी लूंगा', SAID).ok).toBe(false);
    expect(approve('पुलिस के पास', 'मैं पुलिस के पास गई थी').ok).toBe(false);
    expect(loadLearned()).toEqual([]);
  });

  it('a learned phrase still respects negation, and reset forgets it', () => {
    approve('ज़मीन छीन', SAID);
    expect(scanThreat('तेरी ज़मीन छीन नहीं सकते').level).toBe('none');
    expect(scanThreat(SAID).level).toBe('strong');
    clearStore();
    expect(scanThreat(SAID).level).toBe('none');
  });
});
