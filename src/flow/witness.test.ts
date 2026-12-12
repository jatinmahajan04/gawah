import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { verifyChain } from '../evidence';
import { FakeIO, TEST_NOW, fakeCall, play } from './testkit';
import { LENDER_QUESTION, NO_LIVE, NOTHING_HEARD, WITNESS_INTRO, witnessFlow } from './witness';
import { CLEAN_CALL, DISCLOSURE } from './call';

const night = new Date(2026, 10, 29, 21, 15);
const day = new Date(2026, 10, 29, 11, 0);

function withCall(lines: string[], start: Date, audio = false): FakeIO {
  const io = new FakeIO([]);
  io.recordCall = fakeCall(lines, start, { audio });
  return io;
}

describe('witness (live call) flow', () => {
  beforeEach(() => clearStore());

  it('a real night-time threat: she confirms the agent said it, the promise is read back, and a sealed grade-A complaint is filed', async () => {
    const io = withCall(
      ['हेलो, आपकी EMI बाकी है', 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे', 'मैं 5 तारीख तक 2000 रुपये दे दूँगी'],
      night,
      true,
    );
    const { say } = await play(witnessFlow, undefined, [], io);
    expect(io.lines.slice(0, 2)).toEqual([WITNESS_INTRO, DISCLOSURE]);
    expect(io.lines.at(-1)).toBe('कॉल में सुना: "पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे"। क्या यह एजेंट ने कहा था?');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe('आपने 5 तारीख तक 2,000 रुपये देने का वादा किया। सही है?');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(LENDER_QUESTION);
    await say('सवेरा फाइनेंस');
    expect(io.lines.at(-1)).toContain('शिकायत भेज दूँ?');
    expect(io.lines.at(-1)).toContain('दो नियम टूटे');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');

    const st = loadStore();
    expect(st.calls[0]).toMatchObject({ scenario: 'live', lender: 'सवेरा फाइनेंस' });
    expect(st.promises[0]).toMatchObject({ amount: 2000, confirmed: true });
    const c = st.complaints[0];
    expect(c.verification).toMatchObject({ grade: 'A', tier: 1 });
    expect(c.slots.agentSaid).toBe('पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे');
    expect(c.chain!.map((x) => x.who)).toEqual(['gawah', 'unknown', 'agent', 'unknown', 'gawah']);
    expect(c.chain!.at(-1)).toMatchObject({ kind: 'audio', audioHash: 'a'.repeat(64) });
    expect(await verifyChain(c.chain!)).toEqual({ ok: true });
  });

  it("her own angry words are not counted against her: she says the agent didn't say it", async () => {
    const io = withCall(['मुझे परेशान मत करो, मैं पुलिस को बता दूँगी', 'ठीक है, कल बात करते हैं'], day);
    const { say } = await play(witnessFlow, undefined, [], io);
    expect(io.lines.at(-1)).toContain('क्या यह एजेंट ने कहा था?');
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(CLEAN_CALL);
    expect(loadStore().complaints).toHaveLength(0);
    expect(loadStore().calls[0].transcript.find((l) => l.text.includes('पुलिस'))?.speaker).toBe('borrower');
  });

  it('nothing heard: says so plainly and files nothing', async () => {
    const io = withCall([], day);
    await play(witnessFlow, undefined, [], io);
    expect(io.lines.at(-1)).toBe(NOTHING_HEARD);
  });

  it('no live recording support: tells her to open Chrome', async () => {
    const io = new FakeIO([]);
    await play(witnessFlow, undefined, [], io);
    expect(io.lines.at(-1)).toBe(NO_LIVE);
  });

  it('uses the real start time of the call for the hours rule', async () => {
    const io = withCall(['आपकी EMI बाकी है, कब तक जमा करेंगी?'], new Date(TEST_NOW.getFullYear(), TEST_NOW.getMonth(), TEST_NOW.getDate(), 18, 30));
    const { say } = await play(witnessFlow, undefined, [], io);
    expect(io.lines.at(-1)).toBe(LENDER_QUESTION);
    await say('सवेरा फाइनेंस');
    expect(io.lines.at(-1)).toContain('शाम 6 बजे के बाद फ़ोन');
  });
});
