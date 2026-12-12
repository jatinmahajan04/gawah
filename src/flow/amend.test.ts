import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { verifyChain } from '../evidence';
import { complaintFlow } from './complaint';
import { AMEND_PICK, AMEND_WHAT, amendFlow, askFlow, wantsAmend } from './ask';
import { SCREEN_TEXT_LINE } from './runner';
import { play } from './testkit';

const EXAMPLE = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';

async function fileOne(lender = 'सवेरा फाइनेंस') {
  await play(complaintFlow, {}, [EXAMPLE, lender, 'हाँ', 'हाँ']);
  return loadStore().complaints.at(-1)!;
}

beforeEach(() => clearStore());

describe('changing a filed complaint by voice', () => {
  it('detects the wish to change, without catching ordinary questions', () => {
    expect(wantsAmend('मुझे शिकायत में कुछ जोड़ना है')).toBe(true);
    expect(wantsAmend('शिकायत वापस लेनी है')).toBe(true);
    expect(wantsAmend('कुछ बदलना है')).toBe(true);
    expect(wantsAmend('मेरी शिकायत का क्या हुआ?')).toBe(false);
    expect(wantsAmend('कितनी शिकायतें भेजी हैं?')).toBe(false);
    expect(wantsAmend('मैंने क्या वादा किया था?')).toBe(false);
  });

  it('one complaint: "कुछ जोड़ना है" -> what -> read-back -> हाँ appends, original kept, seal intact', async () => {
    const original = await fileOne();
    const { io, runner, say } = await play(askFlow, undefined, ['मुझे शिकायत में कुछ जोड़ना है']);
    expect(io.lines.at(-1)).toBe(AMEND_WHAT);
    await say('उसने मेरी सास को भी फ़ोन किया था');
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस वाली शिकायत में यह जोड़ दूँ: "उसने मेरी सास को भी फ़ोन किया था"? आपकी पहली बात वैसी ही रहेगी।');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe('जोड़ दिया। आपकी पहली बात भी वैसी ही रहेगी।');
    expect(runner.getSnapshot().state).toBe('done');
    const c = loadStore().complaints.at(-1)!;
    expect(c.amendments?.[0]).toMatchObject({ kind: 'add', text: 'उसने मेरी सास को भी फ़ोन किया था' });
    expect(JSON.stringify(c.chain!.slice(0, original.chain!.length))).toBe(JSON.stringify(original.chain));
    expect(await verifyChain(c.chain!)).toEqual({ ok: true });
  });

  it('withdrawal said in one go goes straight to the read-back, and the reply promises RBI will call', async () => {
    await fileOne();
    const { io, say } = await play(askFlow, undefined, ['सवेरा वाली शिकायत वापस लेनी है']);
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस वाली शिकायत वापस लेने की बात दर्ज कर दूँ? आपकी पहली बात भी RBI के पास रहेगी।');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('RBI आपसे अपने नंबर से खुद बात करेगा');
    const c = loadStore().complaints.at(-1)!;
    expect(c.amendments?.[0].kind).toBe('withdraw');
    expect(c.status).toBe('भेजी गई (डेमो)');
  });

  it('several complaints: asks which one, picks by company', async () => {
    await fileOne('सवेरा फाइनेंस');
    await fileOne('उजाला फाइनेंस');
    const { io, say } = await play(askFlow, undefined, ['शिकायत में कुछ जोड़ना है']);
    expect(io.lines.at(-1)).toBe(AMEND_PICK);
    await say('उजाला वाली');
    expect(io.lines.at(-1)).toBe(AMEND_WHAT);
    await say('अगले दिन फिर से रात को फ़ोन आया');
    await say('हाँ');
    const list = loadStore().complaints;
    expect(list.find((c) => c.slots.lender === 'उजाला फाइनेंस')?.amendments).toHaveLength(1);
    expect(list.find((c) => c.slots.lender === 'सवेरा फाइनेंस')?.amendments).toBeUndefined();
  });

  it('"नहीं" at the read-back saves nothing and asks again', async () => {
    await fileOne();
    const { io, say } = await play(askFlow, undefined, ['कुछ जोड़ना है', 'सास को भी फ़ोन किया']);
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(`ठीक है। ${AMEND_WHAT}`);
    expect(loadStore().complaints.at(-1)!.amendments).toBeUndefined();
  });

  it('filler as the change is not accepted; the third try points to the typing box', async () => {
    await fileOne();
    const { io, runner } = await play(amendFlow, { amendRef: loadStore().complaints[0].ref }, ['हम्म', 'पता नहीं', 'अच्छा']);
    expect(io.lines.filter((l) => l === AMEND_WHAT).length).toBeGreaterThanOrEqual(2);
    expect(io.lines).toContain(SCREEN_TEXT_LINE);
    expect(runner.getSnapshot().showText).toBe(true);
    expect(loadStore().complaints[0].amendments).toBeUndefined();
  });

  it('no complaints yet: says so, nothing crashes', async () => {
    const { io, runner } = await play(askFlow, undefined, ['शिकायत में कुछ जोड़ना है']);
    expect(io.lines.at(-1)).toBe('अभी कोई शिकायत दर्ज नहीं है, जिसमें कुछ जोड़ा जा सके।');
    expect(runner.getSnapshot().state).toBe('done');
  });

  it('from the letter button: starts at "what", for that complaint', async () => {
    const c = await fileOne();
    const { io, say } = await play(amendFlow, { amendRef: c.ref }, []);
    expect(io.lines).toEqual([AMEND_WHAT]);
    await say('उसने कुछ नहीं कहा था, गलती से बोल दिया');
    await say('हाँ');
    expect(loadStore().complaints[0].amendments?.[0].kind).toBe('soften');
  });
});
