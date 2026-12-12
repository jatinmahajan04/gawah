import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { wantsToStop } from '../parse/slots';
import { NOT_STARTED_LINE, STOPPED_LINE, complaintFlow } from './complaint';
import { asFirstTimeUser, play } from './testkit';

const EXAMPLE = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';
const STOP = 'मुझे शिकायत नहीं दर्ज करवानी है';

beforeEach(() => clearStore());

describe('"मुझे शिकायत नहीं दर्ज करवानी" stops the complaint, wherever she says it', () => {
  it.each(['मुझे शिकायत नहीं दर्ज करवानी है', 'शिकायत नहीं करनी', 'रहने दो', 'नहीं करवानी शिकायत', 'cancel', 'मुझे कंप्लेंट नहीं चाहिए'])(
    'stop: %s',
    (t) => expect(wantsToStop(t)).toBe(true),
  );
  it.each([
    'एजेंट ने कहा शिकायत नहीं करनी वरना घर आ जाएंगे',
    'उसने बोला शिकायत की तो देख लेंगे',
    'पैसे नहीं दिए तो घर आएंगे',
    'मुझे शिकायत दर्ज करवानी है',
  ])('not a stop: %s', (t) => expect(wantsToStop(t)).toBe(false));

  it('at the start: nothing started, nothing saved', async () => {
    const { io, runner } = await play(complaintFlow, {}, [STOP]);
    expect(io.lines.at(-1)).toBe(NOT_STARTED_LINE);
    expect(runner.getSnapshot().state).toBe('done');
    expect(loadStore().complaints).toHaveLength(0);
  });

  it('at the company question: stops (and is never taken as a company name)', async () => {
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE]);
    await say(STOP);
    expect(io.lines.at(-1)).toBe(STOPPED_LINE);
    expect(io.lines.join(' ')).not.toContain('दर्ज करवानी, सही?');
    expect(loadStore().complaints).toHaveLength(0);
  });

  it('at the company check, the family question and the read-back', async () => {
    for (const steps of [['सवेरा फाइनेंस'], ['सवेरा फाइनेंस', 'हाँ']]) {
      clearStore();
      const { io, say } = await play(complaintFlow, {}, ['कल रात 10 बजे एजेंट ने धमकी दी']);
      for (const s of steps) await say(s);
      await say(STOP);
      expect(io.lines.at(-1)).toBe(STOPPED_LINE);
      expect(loadStore().complaints).toHaveLength(0);
    }
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    expect(io.lines.at(-1)).toMatch(/^आपकी शिकायत:/);
    await say('नहीं, मुझे शिकायत नहीं करवानी');
    expect(io.lines.at(-1)).toBe(STOPPED_LINE);
    expect(loadStore().complaints).toHaveLength(0);
  });

  it('at the check question, "जाँच नहीं करवानी" is a no to the check, not a stop', async () => {
    asFirstTimeUser();
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ', 'हाँ']);
    await say('नहीं, जाँच नहीं करवानी');
    expect(io.lines.at(-1)).not.toBe(STOPPED_LINE);
    expect(io.lines.at(-1)).toContain('जाँच कर लूँ?');
  });

  it("reporting the agent's threat is still a complaint", async () => {
    const { io } = await play(complaintFlow, {}, ['सवेरा फाइनेंस के एजेंट ने कहा शिकायत नहीं करनी वरना घर आ जाएंगे']);
    expect(io.lines.at(-1)).not.toBe(NOT_STARTED_LINE);
  });
});
