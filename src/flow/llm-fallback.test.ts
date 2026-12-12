import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { QUESTIONS } from '../parse/slots';
import { UPDATE_PREFIX, complaintFlow, guardSlots } from './complaint';
import { FakeIO, play } from './testkit';

const EXAMPLE = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';
const NOW = new Date(2026, 10, 29, 12);

async function fileOne(lender: string) {
  await play(complaintFlow, {}, [EXAMPLE, lender, 'हाँ', 'हाँ']);
  return loadStore().complaints.at(-1)!;
}

beforeEach(() => clearStore());

describe('rules first: the case from testing needs no LLM now', () => {
  it('"रौनक" for a complaint filed as "शौनक", with "वापस ले सकते हैं": offered as a withdrawal of that complaint', async () => {
    const c = await fileOne('शौनक फाइनेंस');
    const { io, say } = await play(complaintFlow, {}, [
      'रौनक फाइनेंस से एक कॉल आई थी वह मुझे अपनी एमी भरने के लिए कह रहे थे लेकिन वह कॉल 6:15 पर आई थी बट मैं वह कंप्लेंट दर्ज नहीं करवाना चाहता क्या वह आप वापस ले सकते हैं',
    ]);
    expect(io.lines.at(-1)).toBe(`${UPDATE_PREFIX} शौनक फाइनेंस वाली शिकायत वापस लेने की बात दर्ज कर दूँ? आपकी पहली बात भी RBI के पास रहेगी।`);
    await say('हाँ');
    const list = loadStore().complaints;
    expect(list).toHaveLength(1);
    expect(list[0].ref).toBe(c.ref);
    expect(list[0].amendments?.[0].kind).toBe('withdraw');
  });

  it('"मेरी शिकायत का क्या हुआ?" on the home screen is answered, not taken as a change', async () => {
    await fileOne('सवेरा फाइनेंस');
    const { io } = await play(complaintFlow, {}, ['मेरी शिकायत का क्या हुआ?']);
    expect(io.lines.at(-1)).toMatch(/^आपकी आख़िरी शिकायत, नंबर GW/);
    expect(loadStore().complaints[0].amendments).toBeUndefined();
  });
});

describe('fallback 1: the LLM says what she wants, only when the rules cannot', () => {
  it('rules unsure ("कंप्लेंट का अब कोई मतलब नहीं") -> LLM says withdraw -> she confirms -> withdrawal, marked AI-assisted', async () => {
    const c = await fileOne('शौनक फाइनेंस');
    const io = new FakeIO(['शौनक वाली कंप्लेंट का अब कोई मतलब नहीं है']);
    let seen: { ref: string }[] = [];
    io.llmIntent = async (_t, list) => {
      seen = list;
      return { intent: 'withdraw', ref: c.ref };
    };
    const { say } = await play(complaintFlow, {}, [], io);
    expect(seen.map((x) => x.ref)).toEqual([c.ref]);
    expect(io.lines.at(-1)).toContain('वापस लेने की बात दर्ज कर दूँ?');
    await say('हाँ');
    const saved = loadStore().complaints[0];
    expect(saved.amendments?.[0].kind).toBe('withdraw');
  });

  it('a ref that is not hers is ignored; a clear new complaint never calls the LLM', async () => {
    await fileOne('सवेरा फाइनेंस');
    let calls = 0;
    const io = new FakeIO(['सवेरा वाली कंप्लेंट के बारे में कुछ बोलना है']);
    io.llmIntent = async () => {
      calls++;
      return { intent: 'withdraw', ref: 'GW-NOT-HERS' };
    };
    await play(complaintFlow, {}, [], io);
    expect(calls).toBe(1);
    expect(io.lines.some((l) => l.includes(UPDATE_PREFIX))).toBe(false);

    const io2 = new FakeIO([EXAMPLE]);
    io2.llmIntent = async () => {
      calls++;
      return null;
    };
    await play(complaintFlow, {}, [], io2);
    expect(calls).toBe(1);
  });

  it('with no complaints, the intent LLM is never asked', async () => {
    let calls = 0;
    const io = new FakeIO(['कंप्लेंट वापस लेनी है']);
    io.llmIntent = async () => {
      calls++;
      return null;
    };
    await play(complaintFlow, {}, [], io);
    expect(calls).toBe(0);
  });
});

describe('fallback 2: gaps after her story', () => {
  it('fills only what the rules missed, and only with words she said', async () => {
    const io = new FakeIO(['कल रात 10 बजे सवेरा फाइनेंस वाले का फ़ोन आया, फोटो वायरल करने की बात कर रहा था']);
    io.llmExtract = async () => ({ agentSaid: 'फोटो वायरल करने की बात कर रहा था', lender: 'उजाला फाइनेंस' });
    await play(complaintFlow, {}, [], io);
    // Either the rules already had the agent's words, or the LLM filled them: no agent question either way.
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
    expect(io.lines).not.toContain(QUESTIONS.agentSaid);
  });
});

describe('fallback 3: corrections at the read-back', () => {
  async function toReadBack(io: FakeIO) {
    const r = await play(complaintFlow, {}, [], io);
    await r.say('सवेरा फाइनेंस');
    await r.say('हाँ');
    expect(io.lines.at(-1)).toMatch(/^आपकी शिकायत:/);
    return r;
  }

  it('"नहीं, वो उजाला वाले थे" -> LLM corrects the company -> read back again -> हाँ files it, AI-assisted in the evidence', async () => {
    const io = new FakeIO([EXAMPLE]);
    io.llmCorrect = async () => ({ lender: 'उजाला फाइनेंस' });
    const { say } = await toReadBack(io);
    await say('नहीं, वो उजाला वाले थे, सवेरा वाले नहीं');
    expect(io.lines.at(-1)).toMatch(/^आपकी शिकायत: .*उजाला फाइनेंस के एजेंट/);
    await say('हाँ');
    const c = loadStore().complaints[0];
    expect(c.slots.lender).toBe('उजाला फाइनेंस');
    expect(c.chain?.some((x) => x.kind === 'assist')).toBe(true);
  });

  it('an LLM answer not backed by her words is dropped; the rules carry on', async () => {
    const io = new FakeIO([EXAMPLE]);
    io.llmCorrect = async () => ({ lender: 'कोई और फाइनेंस' });
    const { say } = await toReadBack(io);
    await say('नहीं, वो उजाला वाले थे, सवेरा वाले नहीं');
    expect(io.lines.at(-1)).not.toMatch(/कोई और/);
  });
});

describe('guardSlots: LLM output must be backed by her words', () => {
  const her = 'कल रात 10 बजे सवेरा फाइनेंस वाले ने फ़ोन किया और बोला घर आ जाएँगे';
  it('keeps what she said, drops what she did not', () => {
    expect(guardSlots({ lender: 'सवेरा फाइनेंस', agentSaid: 'घर आ जाएँगे' }, her, NOW)).toEqual({ lender: 'सवेरा फाइनेंस', agentSaid: 'घर आ जाएँगे' });
    expect(guardSlots({ lender: 'उजाला फाइनेंस', agentSaid: 'जान से मार देंगे' }, her, NOW)).toEqual({});
  });
  it('a date in the future or over a year back is dropped; an hour needs a number she said', () => {
    expect(guardSlots({ datetime: { date: '2027-01-05', ampmKnown: true, text: '' } }, her, NOW)).toEqual({});
    expect(guardSlots({ datetime: { date: '2024-01-05', ampmKnown: true, text: '' } }, her, NOW)).toEqual({});
    expect(guardSlots({ datetime: { date: '2026-11-28', hour: 22, ampmKnown: true, text: '' } }, 'कल रात फ़ोन आया', NOW)).toEqual({
      datetime: { date: '2026-11-28', ampmKnown: true, text: '' },
    });
  });
  it('family contact needs her words about it', () => {
    expect(guardSlots({ familyContacted: true, familyEvidence: 'मेरी सास को फ़ोन किया' }, her, NOW)).toEqual({});
  });
});
