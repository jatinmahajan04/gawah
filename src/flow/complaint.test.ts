import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore, loadStore } from '../store';
import { QUESTIONS } from '../parse/slots';
import { CONSENT_AGAIN, CONSENT_QUESTION, LOAN_AGAIN, TOPIC_QUESTION } from './complaint';
import {
  EDIT_QUESTION,
  GREETING,
  LENDER_AGAIN,
  NOT_SAVED_LINE,
  PERIOD_QUESTION,
  SAVED_LINE,
  complaintFlow,
  detectField,
  lenderFromReply,
} from './complaint';
import { IDLE_LINE, UNCLEAR_LINE, YESNO_HINT } from './runner';
import { TEST_NOW, alts, asFirstTimeUser, error, low, play, settle, silence } from './testkit';

const EXAMPLE = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';
const AMBIGUOUS = 'सवेरा फाइनेंस के एजेंट ने परसों 10 बजे फ़ोन करके धमकी दी';
const READBACK =
  'आपकी शिकायत: 28 नवंबर रात 10 बजे, सवेरा फाइनेंस के एजेंट ने कहा, "घर आकर सबके सामने बेइज़्ज़ती करेंगे"। घर-परिवार के बारे में आपने बताया, "मेरे भाई को भी फ़ोन किया"। यह RBI के तीन नियमों के ख़िलाफ़ है: शाम 6 बजे के बाद फ़ोन, धमकी या बेइज़्ज़ती और घरवालों या पड़ोसियों से संपर्क। भेज दूँ?';

beforeEach(() => clearStore());

describe('complaint flow: happy path', () => {
  it('example sentence -> exactly one follow-up (lender), lender confirm, read-back, file', async () => {
    const { io, runner, say } = await play(complaintFlow, { greet: true }, [EXAMPLE]);
    expect(io.lines).toEqual([GREETING, QUESTIONS.lender]);
    expect(runner.getSnapshot().state).toBe('ask-lender');

    await say('सवेरा फाइनेंस');
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
    expect(runner.getSnapshot().state).toBe('confirmLender');

    await say('हाँ');
    expect(io.lines.at(-1)).toBe(READBACK);
    expect(io.lines.at(-1)).toContain('तीन नियमों');
    expect(runner.getSnapshot().state).toBe('confirm');
    expect(io.lines.filter((l) => Object.values(QUESTIONS).includes(l))).toHaveLength(1);

    await say('हाँ');
    const snap = runner.getSnapshot();
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');
    expect(snap.screen).toBe('letter');
    expect(snap.state).toBe('done');
    expect(snap.letter?.ref).toBe('GW-20261129-001');
    expect(snap.letter?.status).toBe('भेजी गई (डेमो)');
    expect(snap.letter?.letterHi).toContain('सवेरा फाइनेंस');
    expect(snap.letter?.letterEn).toContain('GW-20261129-001');
    const store = loadStore();
    expect(store.complaints).toHaveLength(1);
    expect(store.complaints[0].rules.map((r) => r.status)).toEqual(['fail', 'fail', 'fail', 'unsure']);
  });

  it('second complaint the same day gets seq 002', async () => {
    const first = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ', 'हाँ']);
    expect(first.runner.getSnapshot().letter?.ref).toBe('GW-20261129-001');
    const second = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ', 'हाँ']);
    expect(second.runner.getSnapshot().letter?.ref).toBe('GW-20261129-002');
  });

  it('logs her lines and Gawah lines', async () => {
    const { runner } = await play(complaintFlow, {}, [EXAMPLE]);
    const log = runner.getSnapshot().log;
    expect(log.map((l) => l.who)).toEqual(['gawah', 'user', 'gawah']);
    expect(log[1].text).toBe(EXAMPLE);
    expect(runner.getSnapshot().caption).toEqual({ who: 'gawah', text: QUESTIONS.lender });
  });
});

describe('complaint flow: time', () => {
  it('"10 बजे" with no part of day -> "सुबह या रात?" then continues', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [AMBIGUOUS]);
    expect(io.lines.at(-1)).toBe(PERIOD_QUESTION);
    expect(runner.getSnapshot().state).toBe('askPeriod');
    await say('रात');
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
    await say('हाँ');
    // family not mentioned -> asked
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('नहीं');
    expect(io.lines.at(-1)).toContain('27 नवंबर रात 10 बजे');
    expect(io.lines.at(-1)).toContain('दो नियमों');
  });

  it('"2 बजे" answered "रात" is 2 am, as "कल रात 2 बजे" said inline (not afternoon)', async () => {
    const { io, say } = await play(complaintFlow, {}, ['सवेरा फाइनेंस के एजेंट ने कल 2 बजे फ़ोन करके धमकी दी']);
    expect(io.lines.at(-1)).toBe(PERIOD_QUESTION);
    await say('रात', 'हाँ', 'किसी से नहीं');
    expect(io.lines.at(-1)).toContain('28 नवंबर रात 2 बजे');
    expect(io.lines.at(-1)).toContain('दो नियमों');
  });

  it('a time without a day asks the day; "याद नहीं" is accepted and said plainly in the read-back', async () => {
    const { io, say } = await play(complaintFlow, {}, ['सवेरा फाइनेंस के एजेंट ने रात 9 बजे फ़ोन करके धमकी दी']);
    // What and when come before the company.
    expect(io.lines.at(-1)).toBe('किस दिन की बात है?');
    await say('याद नहीं');
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('किसी से नहीं');
    expect(io.lines.at(-1)).toContain('रात 9 बजे, दिन पता नहीं');
  });

  it('"10 दिन पहले" is understood and read back with the date', async () => {
    const { io, say } = await play(complaintFlow, {}, ['सवेरा फाइनेंस के एजेंट ने 10 दिन पहले रात 9 बजे फ़ोन करके धमकी दी']);
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('किसी से नहीं');
    expect(io.lines.at(-1)).toContain('10 दिन पहले, यानी 19 नवंबर रात 9 बजे');
  });

  it('a day without an hour asks the time question', async () => {
    const { io, say } = await play(complaintFlow, {}, ['सवेरा फाइनेंस के एजेंट ने कल धमकी दी']);
    expect(io.lines.at(-1)).toBe('फ़ोन कितने बजे आया था?');
    await say('सुबह 7 बजे');
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('किसी से नहीं');
    expect(io.lines.at(-1)).toContain('28 नवंबर सुबह 7 बजे');
  });

  it('an unclear period answer re-asks, then skips', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [AMBIGUOUS]);
    await say('पता नहीं');
    expect(io.lines.at(-1)).toContain(PERIOD_QUESTION);
    expect(runner.getSnapshot().state).toBe('askPeriod');
    await say('पता नहीं');
    expect(runner.getSnapshot().state).toBe('confirmLender');
  });
});

describe('complaint flow: lender confirmation', () => {
  it('"नहीं, उजाला फाइनेंस" takes the new name and confirms again', async () => {
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस']);
    await say('नहीं, उजाला फाइनेंस');
    expect(io.lines.at(-1)).toBe('उजाला फाइनेंस, सही?');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('उजाला फाइनेंस के एजेंट ने');
  });

  it('plain "नहीं" asks for the name again', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस']);
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(LENDER_AGAIN);
    expect(runner.getSnapshot().state).toBe('fixLender');
    await say('उजाला फाइनेंस');
    expect(io.lines.at(-1)).toBe('उजाला फाइनेंस, सही?');
  });

  it('lenderFromReply ignores yes/no words', () => {
    expect(lenderFromReply('नहीं, उजाला फाइनेंस', TEST_NOW)).toBe('उजाला फाइनेंस');
    expect(lenderFromReply('नहीं', TEST_NOW)).toBeUndefined();
    expect(lenderFromReply('नहीं, गलत है', TEST_NOW)).toBeUndefined();
    expect(lenderFromReply('उजाला', TEST_NOW)).toBe('उजाला');
  });
});

describe('complaint flow: confirm never files without a clear yes', () => {
  it('"पतानहीं" at confirm does not file; "हाँ" files', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    expect(runner.getSnapshot().state).toBe('confirm');
    await say('पतानहीं');
    expect(runner.getSnapshot().state).toBe('confirm');
    expect(loadStore().complaints).toHaveLength(0);
    expect(io.lines.at(-1)).toBe(`${YESNO_HINT} ${READBACK}`);
    await say('पता नहीं');
    expect(loadStore().complaints).toHaveLength(0);
    expect(runner.getSnapshot().showYesNo).toBe(false);
    // the third non-answer -> pointed to the screen once, big हाँ / नहीं buttons
    const { SCREEN_YESNO_LINE } = await import('./runner');
    await say('शायद');
    expect(io.lines.at(-1)).toBe(SCREEN_YESNO_LINE);
    expect(runner.getSnapshot().showYesNo).toBe(true);
    expect(loadStore().complaints).toHaveLength(0);
    await say('हाँ');
    expect(loadStore().complaints).toHaveLength(1);
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');
  });

  it('unclear twice by voice; the 3rd time points to the screen once and shows buttons; then quiet; tapped हाँ files', async () => {
    const { SCREEN_YESNO_LINE } = await import('./runner');
    const { io, runner, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    await say(low('हाँ'));
    expect(io.lines.at(-1)).toBe(UNCLEAR_LINE);
    await say(low('हाँ'));
    expect(io.lines.at(-1)).toBe(UNCLEAR_LINE);
    expect(runner.getSnapshot().showYesNo).toBe(false);
    await say(low('हाँ'));
    expect(io.lines.at(-1)).toBe(SCREEN_YESNO_LINE);
    expect(runner.getSnapshot().showYesNo).toBe(true);
    const spoken = io.lines.length;
    await say(low('हाँ'));
    await say(low('हाँ'));
    expect(io.lines.length).toBe(spoken); // no more nagging
    expect(runner.getSnapshot().state).toBe('confirm');
    expect(loadStore().complaints).toHaveLength(0);
    runner.inject('हाँ'); // the हाँ button
    await say();
    expect(loadStore().complaints).toHaveLength(1);
  });

  it('empty alternatives count as unclear', async () => {
    const { io } = await play(complaintFlow, {}, [alts()]);
    expect(io.lines).toEqual([GREETING, UNCLEAR_LINE]);
  });

  it('"हाँ" in one alternative but "नहीं" in another is not a yes', async () => {
    const { runner, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    await say(alts({ transcript: 'हाँ', confidence: 0.8 }, { transcript: 'नहीं', confidence: 0.6 }));
    expect(runner.getSnapshot().state).toBe('confirm');
    expect(loadStore().complaints).toHaveLength(0);
  });
});

describe('complaint flow: silence', () => {
  it('silence once repeats the question; twice says "मैं यहीं हूँ..." and stops; mic resumes the same state', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [EXAMPLE, silence, silence]);
    expect(io.lines).toEqual([GREETING, QUESTIONS.lender, QUESTIONS.lender, IDLE_LINE]);
    const snap = runner.getSnapshot();
    expect(snap.idle).toBe(true);
    expect(snap.listening).toBe(false);
    expect(snap.state).toBe('ask-lender');

    io.push('सवेरा फाइनेंस');
    expect(runner.micTap()).toBe(true);
    await say();
    expect(io.lines.slice(-2)).toEqual([QUESTIONS.lender, 'सवेरा फाइनेंस, सही?']);
  });

  it('a tapped answer while idle goes straight into the same state', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ', silence, silence]);
    expect(runner.getSnapshot().idle).toBe(true);
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');
  });
});

describe('complaint flow: editing after read-back', () => {
  it('"नहीं" -> "क्या बदलना है?" -> time with a new value is used directly', async () => {
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(EDIT_QUESTION);
    await say('समय गलत है, सुबह 9 बजे');
    expect(io.lines.at(-1)).toContain('28 नवंबर सुबह 9 बजे');
    expect(io.lines.at(-1)).toContain('दो नियमों');
  });

  it('field without a value re-asks only that field', async () => {
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    await say('नहीं', 'कंपनी का नाम गलत है');
    expect(io.lines.at(-1)).toBe(QUESTIONS.lender);
    await say('उजाला फाइनेंस');
    expect(io.lines.at(-1)).toBe('उजाला फाइनेंस, सही?');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('उजाला फाइनेंस के एजेंट ने');
    expect(io.lines.at(-1)).toContain('भेज दूँ?');
  });

  it('family correction', async () => {
    const { io, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ']);
    await say('नहीं', 'भाई वाली बात गलत है');
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('नहीं');
    expect(io.lines.at(-1)).toContain('दो नियमों');
    expect(io.lines.at(-1)).not.toContain('भाई');
  });

  it('detectField', () => {
    expect(detectField('कंपनी का नाम गलत है')).toBe('lender');
    expect(detectField('टाइम गलत है')).toBe('datetime');
    expect(detectField('तारीख')).toBe('datetime');
    expect(detectField('एजेंट ने क्या कहा वो')).toBe('agentSaid');
    expect(detectField('पड़ोस वाली बात')).toBe('familyContacted');
    expect(detectField('परिवार')).toBe('familyContacted');
    expect(detectField('कुछ भी')).toBeNull();
  });
});

describe('complaint flow: no rule broken', () => {
  it('says so plainly and saves with status सहेजी गई', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [
      'सवेरा फाइनेंस के एजेंट ने कल दोपहर 2 बजे फ़ोन करके कहा कि EMI जमा कर दीजिए',
      'हाँ',
    ]);
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('नहीं');
    expect(io.lines.at(-1)).toContain('कोई नियम टूटा हुआ नहीं दिखता। फिर भी रिकॉर्ड सहेज दूँ?');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(SAVED_LINE);
    expect(runner.getSnapshot().letter?.status).toBe('सहेजी गई');
  });

  const NO_RULE = 'सवेरा फाइनेंस के एजेंट ने कल सुबह 11 बजे फ़ोन करके कहा कि EMI जमा करो';

  it('a plain "नहीं" to "फिर भी रिकॉर्ड सहेज दूँ?" ends without saving', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [NO_RULE, 'हाँ', 'किसी से नहीं']);
    expect(io.lines.at(-1)).toContain('फिर भी रिकॉर्ड सहेज दूँ?');
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(NOT_SAVED_LINE);
    expect(io.lines).not.toContain(EDIT_QUESTION);
    expect(runner.getSnapshot().state).toBe('done');
    expect(loadStore().complaints).toHaveLength(0);
  });

  it('"नहीं, समय गलत है, रात 10 बजे" still edits the field', async () => {
    const { io, say } = await play(complaintFlow, {}, [NO_RULE, 'हाँ', 'किसी से नहीं']);
    await say('नहीं, समय गलत है, रात 10 बजे');
    expect(io.lines.at(-1)).toContain('28 नवंबर रात 10 बजे');
    expect(io.lines.at(-1)).toContain('भेज दूँ?');
  });
});

describe('complaint flow: alternatives, errors, cancel', () => {
  it('slot extraction uses the alternative that fills the most', async () => {
    const { io } = await play(complaintFlow, {}, [
      alts(
        { transcript: 'कल रात 10 बजे एजेंट ने धमकी दी और मेरे भाई को फ़ोन किया', confidence: 0.9 },
        { transcript: 'कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने धमकी दी और मेरे भाई को फ़ोन किया', confidence: 0.7 },
      ),
    ]);
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
  });

  it('a recognition error shows the tap buttons on a yes/no question and never crashes', async () => {
    const { io, runner, say } = await play(complaintFlow, {}, [EXAMPLE, 'सवेरा फाइनेंस', 'हाँ', error('not-allowed')]);
    const snap = runner.getSnapshot();
    expect(snap.error).toContain('माइक');
    expect(snap.showYesNo).toBe(true);
    expect(snap.listening).toBe(false);
    const hears = io.hearCalls;
    runner.inject('हाँ');
    await say();
    expect(io.hearCalls).toBe(hears); // did not hammer the broken mic
    expect(loadStore().complaints).toHaveLength(1);
  });

  it('after a mic error, the next flow listens again', async () => {
    const { io, runner, done } = await play(complaintFlow, {}, [error('network')]);
    expect(runner.getSnapshot().error).toContain('इंटरनेट');
    const hears = io.hearCalls;
    runner.navigate('home');
    await done;
    const again = runner.start(complaintFlow, { greet: false });
    await settle(runner, io, again);
    expect(io.hearCalls).toBe(hears + 1);
    expect(runner.getSnapshot().listening).toBe(true);
    runner.cancel();
  });

  it('cancel aborts listening cleanly', async () => {
    const { io, runner, done } = await play(complaintFlow, {}, []);
    expect(runner.getSnapshot().listening).toBe(true);
    runner.navigate('list');
    await done;
    const snap = runner.getSnapshot();
    expect(snap.flow).toBeNull();
    expect(snap.listening).toBe(false);
    expect(snap.screen).toBe('list');
    expect(io.aborts).toBe(1);
  });

  it('no speech recognition: yes/no buttons are shown straight away', async () => {
    const { FakeIO } = await import('./testkit');
    const io = new FakeIO();
    io.recognitionSupported = false;
    const { runner } = await play(complaintFlow, {}, [], io);
    expect(io.hearCalls).toBe(0);
    expect(runner.getSnapshot().state).toBe('greeting');
  });

  it('LLM output not backed by her words is dropped; after one failed try the LLM reads the answer with her story', async () => {
    const { FakeIO } = await import('./testkit');
    let calls = 0;
    const io = new FakeIO(['कल रात 10 बजे सवेरा फाइनेंस वाले का फ़ोन आया']);
    io.llmExtract = async () => {
      calls++;
      return { agentSaid: 'पैसे नहीं दिए तो देख लेंगे', lender: 'should not be used' };
    };
    const { say } = await play(complaintFlow, {}, [], io);
    expect(calls).toBe(1); // a gap after her story: one read of the whole story
    expect(io.lines.at(-1)).toBe(QUESTIONS.agentSaid); // invented words were dropped
    await say('एजेंट ने');
    expect(calls).toBe(2); // one failed try, then the LLM (with her story for context)
    expect(io.lines.at(-1)).toContain(QUESTIONS.agentSaid);
  });

  it('LLM failure falls back to the rule parser', async () => {
    const { FakeIO } = await import('./testkit');
    const io = new FakeIO([EXAMPLE]);
    io.llmExtract = async () => {
      throw new Error('boom');
    };
    await play(complaintFlow, {}, [], io);
    expect(io.lines.at(-1)).toBe(QUESTIONS.lender);
  });
});

describe('complaint flow: router', () => {
  beforeEach(() => clearStore());

  it('a ration complaint is recognised, confirmed and saved for its module, not filed as a loan complaint', async () => {
    const { io, say } = await play(complaintFlow, {}, ['कोटेदार ने इस महीने अनाज कम दिया']);
    expect(io.lines.at(-1)).toBe('यह राशन दुकान की शिकायत लगती है, सही?');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('राशन दुकान की शिकायत दर्ज करने की सुविधा जल्द शुरू होगी');
    expect(io.lines.at(-1)).toContain('ज़िला शिकायत निवारण अधिकारी');
    const st = loadStore();
    expect(st.records).toHaveLength(1);
    expect(st.records![0]).toMatchObject({ moduleId: 'pds-ration', text: 'कोटेदार ने इस महीने अनाज कम दिया' });
    expect(st.complaints).toHaveLength(0);
  });

  it('"नहीं" to the guessed topic asks which topic; "लोन" goes back to the loan flow', async () => {
    const { io, say } = await play(complaintFlow, {}, ['कोटेदार ने परेशान किया']);
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(TOPIC_QUESTION);
    await say('लोन की बात है');
    expect(io.lines.at(-1)).toBe(LOAN_AGAIN);
    await say('सवेरा फाइनेंस के एजेंट ने कल रात 10 बजे धमकी दी');
    expect(io.lines.at(-1)).toBe('सवेरा फाइनेंस, सही?');
  });

  it('a street-light complaint goes to the general route and is saved', async () => {
    const { io, say } = await play(complaintFlow, {}, ['मेरी गली की लाइट महीने भर से खराब है']);
    expect(io.lines.at(-1)).toBe('यह सरकारी विभाग की शिकायत लगती है, सही?');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('CPGRAMS');
    expect(loadStore().records).toHaveLength(1);
  });

  it('something off-topic asks which topic, and "कुछ और" saves it on the general route', async () => {
    const { io, say } = await play(complaintFlow, {}, ['आज मौसम कैसा है बताओ ज़रा']);
    expect(io.lines.at(-1)).toBe(TOPIC_QUESTION);
    await say('कुछ और');
    expect(io.lines.at(-1)).toContain('सहेज ली है');
    expect(loadStore().records![0].moduleId).toBe('general');
  });

  it('a vague opener gets one gentle re-ask, then the loan flow runs as before', async () => {
    const { io, say } = await play(complaintFlow, {}, ['शिकायत करनी है']);
    expect(io.lines.at(-1)).toBe('ज़रूर। बताइए, क्या हुआ?');
    await say('कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।');
    expect(io.lines.at(-1)).toBe(QUESTIONS.lender);
  });
});

describe('complaint flow: consent and verification', () => {
  beforeEach(() => clearStore());
  const EX = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';

  it('a first-time user is asked for consent once; yes files to the regulator with verification attached', async () => {
    asFirstTimeUser();
    const { io, say } = await play(complaintFlow, {}, [EX]);
    await say('सवेरा फाइनेंस');
    await say('हाँ');
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(CONSENT_QUESTION);
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');
    const c = loadStore().complaints[0];
    expect(c.verification?.tier).toBe(1);
    expect(c.letterEn).toContain('The RBI Ombudsman');
    expect(loadStore().consent).toBe(true);
  });

  it('a "नहीं" to consent is checked once; a second "नहीं" holds the complaint', async () => {
    asFirstTimeUser();
    const { io, say } = await play(complaintFlow, {}, [EX]);
    await say('सवेरा फाइनेंस');
    await say('हाँ');
    await say('हाँ');
    await say('नहीं');
    expect(io.lines.at(-1)).toBe(CONSENT_AGAIN);
    expect(loadStore().complaints).toHaveLength(0);
    await say('नहीं');
    expect(io.lines.at(-1)).toContain('रोकी गई');
    expect(loadStore().complaints[0].status).toBe('रोकी गई (जाँच बाकी)');
  });

  it('"नहीं" then "हाँ" at the check sends it (tier 1) and remembers the yes', async () => {
    asFirstTimeUser();
    const { io, say } = await play(complaintFlow, {}, [EX]);
    await say('सवेरा फाइनेंस');
    await say('हाँ');
    await say('हाँ');
    await say('नहीं');
    await say('हाँ');
    expect(io.lines.at(-1)).toContain('RBI लोकपाल को भेज दी गई');
    expect(loadStore().complaints[0].verification?.tier).toBe(1);
    expect(loadStore().consent).toBe(true);
  });

  it('a no is not remembered: the next complaint asks again', async () => {
    asFirstTimeUser();
    const first = await play(complaintFlow, {}, [EX]);
    await first.say('सवेरा फाइनेंस');
    await first.say('हाँ');
    await first.say('हाँ');
    await first.say('नहीं');
    await first.say('नहीं');
    expect(loadStore().consent).toBeUndefined();
    asFirstTimeUser();
    const second = await play(complaintFlow, {}, [EX]);
    await second.say('सवेरा फाइनेंस');
    await second.say('हाँ');
    await second.say('हाँ');
    expect(second.io.lines.at(-1)).toBe(CONSENT_QUESTION);
  });

  it('the consent question has no "नहीं" in it, so an echo of its last words cannot read as a refusal', () => {
    expect(CONSENT_QUESTION).not.toMatch(/नहीं|ना\b|मत/);
    expect(CONSENT_QUESTION.endsWith('क्या मैं यह जाँच कर लूँ?')).toBe(true);
  });
});

describe('complaint flow: evidence seal', () => {
  beforeEach(() => clearStore());

  it('a filed complaint carries a hash chain of what she said and confirmed, and it verifies', async () => {
    const { verifyChain } = await import('../evidence');
    const { say } = await play(complaintFlow, {}, ['कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।']);
    await say('सवेरा फाइनेंस');
    await say('हाँ');
    await say('हाँ');
    const c = loadStore().complaints[0];
    expect(c.chain!.map((x) => x.kind)).toEqual(['statement', 'answer', 'readback', 'confirm']);
    expect(c.chain![0].ruleIds).toEqual(expect.arrayContaining([2, 3]));
    expect(c.seal).toMatchObject({ algo: 'SHA-256', items: 4, head: c.chain!.at(-1)!.hash });
    expect(await verifyChain(c.chain!)).toEqual({ ok: true });
    expect(c.letterEn).toContain(`head ${c.seal!.head}`);
  });
});

describe('complaint flow: substance first, her exact words', () => {
  beforeEach(() => clearStore());

  it('"एजेंट ने" alone is not a complaint: it asks what the agent said before anything else', async () => {
    const { io, say } = await play(complaintFlow, {}, ['एजेंट ने']);
    expect(io.lines.at(-1)).toBe(QUESTIONS.agentSaid);
    await say('एजेंट ने');
    expect(io.lines.at(-1)).toContain(QUESTIONS.agentSaid);
    await say('बोला आकर मारूंगा');
    expect(io.lines.at(-1)).toBe(QUESTIONS.datetime);
  });

  it('a bare "हाँ" to the family question gets "किससे बात की?", and the read-back uses her answer', async () => {
    const { FAMILY_WHO } = await import('./complaint');
    const { io, say } = await play(complaintFlow, {}, ['कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने धमकी दी']);
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(QUESTIONS.familyContacted);
    await say('हाँ');
    expect(io.lines.at(-1)).toBe(FAMILY_WHO);
    await say('मेरे पड़ोसी से बात की');
    expect(io.lines.at(-1)).toContain('"मेरे पड़ोसी से बात की"');
    expect(io.lines.at(-1)).not.toContain('घरवालों को फ़ोन किया');
  });

  it('changing what the agent said is read back in her new words', async () => {
    const { io, say } = await play(complaintFlow, {}, ['कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने कहा कि पैसे दो']);
    await say('हाँ');
    await say('किसी से नहीं');
    await say('नहीं');
    await say('एजेंट की बात');
    await say('एजेंट ने कहा आकर मारूंगा');
    expect(io.lines.at(-1)).toContain('"आकर मारूंगा"');
    expect(io.lines.at(-1)).toContain('धमकी या बेइज़्ज़ती');
  });
});

describe('read-back of an unquoted story', () => {
  beforeEach(() => clearStore());
  it('quotes only the part about the agent, not "मेरी जो शिकायत थी … दर्ज करानी है"', async () => {
    const { io, say } = await play(complaintFlow, {}, [
      'मेरी जो शिकायत थी जिसमें एजेंट ने मुझे रात 10:00 बजे फोन कर कर कल धमकी दी थी वह शिकायत मुझे दर्ज करानी है',
    ]);
    await say('सवेरा फाइनेंस');
    await say('हाँ');
    // Family question may follow; answer no if asked.
    if (!io.lines.at(-1)!.startsWith('आपकी शिकायत')) await say('नहीं');
    const rb = io.lines.at(-1)!;
    expect(rb).toMatch(/^आपकी शिकायत:/);
    expect(rb).not.toContain('दर्ज करानी');
    expect(rb).not.toContain('मेरी जो शिकायत');
    expect(rb).toContain('"एजेंट ने मुझे रात 10:00 बजे फोन कर कर कल धमकी दी थी"');
  });
});
