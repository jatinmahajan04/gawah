import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { CALLS, CLEAN_CALL, DECLINED_CALL, DISCLOSURE, PROMISE_AGAIN, callFlow, callRules, callDateTime } from './call';
import { askFlow, ASK_PROMPT, MENU_LINE } from './ask';
import { complaintFlow } from './complaint';
import { TEST_NOW, play, silence } from './testkit';

beforeEach(() => clearStore());

const statuses = (sc: 'A' | 'B' | 'C') => callRules(CALLS[sc].text, callDateTime(TEST_NOW, sc)).map((r) => `${r.id}:${r.status}`);

describe('call rule outcomes (lender lines only)', () => {
  it('A 11:00 am EMI reminder: nothing broken', () => {
    expect(statuses('A')).toEqual(['1:pass', '2:pass', '3:pass', '4:unsure']);
  });
  it('B 9:15 pm humiliation threat: rules 1 and 2', () => {
    expect(statuses('B')).toEqual(['1:fail', '2:fail', '3:pass', '4:unsure']);
  });
  it('C 2:00 pm threat to tell her brother: rule 3', () => {
    expect(statuses('C')).toEqual(['1:pass', '2:pass', '3:fail', '4:unsure']);
  });
});

describe('call flow', () => {
  it('A: disclosure, lender line in the lender voice, silence is no reply, clean call saved', async () => {
    const { io, runner } = await play(callFlow, { scenario: 'A' }, [silence]);
    expect(io.said[0]).toEqual({ text: DISCLOSURE, voice: 'gawah' });
    expect(io.said[1]).toEqual({ text: CALLS.A.text, voice: 'lender' });
    expect(io.lines.at(-1)).toBe(CLEAN_CALL);
    const snap = runner.getSnapshot();
    expect(snap.state).toBe('done');
    expect(snap.call?.ended).toBe(true);
    expect(snap.call?.rules?.map((r) => r.status)).toEqual(['pass', 'pass', 'pass', 'unsure']);
    expect(snap.log.find((l) => l.who === 'lender')?.text).toBe(CALLS.A.text);
    const calls = loadStore().calls;
    expect(calls).toHaveLength(1);
    expect(calls[0].scenario).toBe('A');
    expect(calls[0].startedAt).toBe('2026-11-29T11:00');
    expect(calls[0].transcript.map((l) => l.speaker)).toEqual(['gawah', 'lender']);
  });

  it("A: her own threatening words never trigger a rule", async () => {
    const { io, runner } = await play(callFlow, { scenario: 'A' }, ['धमकी मत दो, मैं पुलिस को और अपने भाई को बता दूँगी']);
    expect(io.lines.at(-1)).toBe(CLEAN_CALL);
    expect(runner.getSnapshot().call?.lines.map((l) => l.speaker)).toEqual(['gawah', 'lender', 'borrower']);
  });

  it('B: promise read back, confirmed, rules 1+2 broken, complaint filed from the call', async () => {
    const { io, runner, say } = await play(callFlow, { scenario: 'B' }, ['मैं 5 तारीख तक 2,000 रुपये दे दूँगी']);
    expect(io.lines.at(-1)).toBe('आपने 5 तारीख तक 2,000 रुपये देने का वादा किया। सही है?');
    await say('हाँ');
    const promise = loadStore().promises[0];
    expect(promise).toMatchObject({ amount: 2000, date: '2026-12-05', confirmed: true });
    expect(io.lines.at(-1)).toContain('शिकायत भेज दूँ?');
    expect(io.lines.at(-1)).toContain('दो नियम टूटे');
    expect(runner.getSnapshot().call?.rules?.map((r) => r.status)).toEqual(['fail', 'fail', 'pass', 'unsure']);
    expect(loadStore().calls[0].promiseId).toBe(promise.id);

    await say('हाँ');
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');
    const snap = runner.getSnapshot();
    expect(snap.screen).toBe('letter');
    const c = loadStore().complaints[0];
    expect(c.source).toBe('call');
    expect(c.slots.lender).toBe('सवेरा फाइनेंस');
    expect(c.slots.agentSaid).toBe(CALLS.B.text);
    expect(c.slots.datetime).toMatchObject({ date: '2026-11-29', hour: 21, minute: 15, ampmKnown: true });
    expect(c.evidence?.map((l) => l.speaker)).toEqual(['gawah', 'lender', 'borrower']);
    expect(c.letterHi).toContain('कॉल का रिकॉर्ड');
    expect(loadStore().calls[0].complaintRef).toBe(c.ref);
    // Grade A evidence: every call line sealed, the agent's line tagged with the rule it breaks.
    expect(c.verification).toMatchObject({ grade: 'A', tier: 1 });
    expect(c.chain!.map((x) => x.who)).toEqual(['gawah', 'agent', 'borrower']);
    expect(c.chain![1].ruleIds).toEqual([2]);
    const { verifyChain } = await import('../evidence');
    expect(await verifyChain(c.chain!)).toEqual({ ok: true });
    expect(snap.call?.complaintRef).toBe(c.ref);
  });

  it('B: promise "no" -> asks again and reads back again', async () => {
    const { io, say } = await play(callFlow, { scenario: 'B' }, ['मैं 5 तारीख तक 2,000 रुपये दे दूँगी']);
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(PROMISE_AGAIN);
    await say('10 तारीख तक 1500 रुपये');
    expect(io.lines.at(-1)).toBe('आपने 10 तारीख तक 1,500 रुपये देने का वादा किया। सही है?');
  });

  it('C: rule 3 broken; declining files nothing', async () => {
    const { io, runner, say } = await play(callFlow, { scenario: 'C' }, [silence]);
    expect(io.lines.at(-1)).toBe('दोपहर 2 बजे की इस कॉल में RBI का एक नियम टूटा: घरवालों को बताने की धमकी। शिकायत भेज दूँ?');
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(DECLINED_CALL);
    expect(loadStore().complaints).toHaveLength(0);
    expect(loadStore().calls).toHaveLength(1);
    expect(runner.getSnapshot().call?.rules?.find((r) => r.id === 3)?.status).toBe('fail');
  });

  it('C: filed complaint carries family contact from rule 3', async () => {
    await play(callFlow, { scenario: 'C' }, [silence, 'हाँ']);
    const c = loadStore().complaints[0];
    expect(c.slots.familyContacted).toBe(true);
    expect(c.status).toBe('भेजी गई (डेमो)');
  });

  it('no mic: the call can still be watched (reply skipped)', async () => {
    const { FakeIO } = await import('./testkit');
    const io = new FakeIO();
    io.recognitionSupported = false;
    const { runner } = await play(callFlow, { scenario: 'A' }, [], io);
    expect(io.lines.at(-1)).toBe(CLEAN_CALL);
    expect(runner.getSnapshot().state).toBe('done');
  });
});

describe('ask flow', () => {
  it('answers from saved data', async () => {
    await play(complaintFlow, {}, [
      'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।',
      'सवेरा फाइनेंस',
      'हाँ',
      'हाँ',
    ]);
    const { io, runner } = await play(askFlow, undefined, ['कितनी शिकायतें भेजी हैं?']);
    expect(io.lines[0]).toBe(ASK_PROMPT);
    expect(io.lines.at(-1)).toContain('आपने एक शिकायत भेजी है।');
    expect(runner.getSnapshot().state).toBe('done');
  });

  it('unknown question: says it does not have it and offers the common questions by number', async () => {
    const { io, say } = await play(askFlow, undefined, ['आज मौसम कैसा है?']);
    expect(io.lines.at(-1)).toBe(MENU_LINE);
    expect(io.lines.at(-1)).toContain('यह मेरे पास नहीं है।');
    await say('दो');
    expect(io.lines.at(-1)).toBe('अभी तक कोई शिकायत दर्ज नहीं हुई।');
  });

  it('still not understood after the menu twice: plainly says it does not have it', async () => {
    const { io, say } = await play(askFlow, undefined, ['आज मौसम कैसा है?']);
    await say('कुछ भी');
    expect(io.lines.at(-1)).toBe(MENU_LINE);
    await say('पता नहीं');
    expect(io.lines.at(-1)).toBe('यह मेरे पास नहीं है।');
  });

  it('"…का क्या स्टेटस है" with the topic misheard still answers the complaint status', async () => {
    const { answerQuestion } = await import('../store');
    expect(answerQuestion('गायों का क्या स्टेटस है', { complaints: [], calls: [], promises: [] })).toBe('अभी तक कोई शिकायत दर्ज नहीं हुई।');
  });
});
