import { describe, expect, it } from 'vitest';
import {
  findAgentWords,
  QUESTIONS,
  answerForSlot,
  extractPromise,
  extractSlots,
  findCallCount,
  findLender,
  formatPromiseHi,
  missingSlots,
  splitClauses,
} from './slots';

const now = new Date(2026, 10, 29, 12, 0); // Sunday
const DEMO =
  'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';

describe('extractSlots: the demo complaint', () => {
  const s = extractSlots(DEMO, { now });

  it('datetime is 2026-11-28 22:00 with am/pm known', () => {
    expect(s.datetime).toMatchObject({ date: '2026-11-28', hour: 22, ampmKnown: true });
  });

  it('agentSaid holds the threat', () => {
    expect(s.agentSaid).toContain('घर आकर सबके सामने बेइज़्ज़ती करेंगे');
  });

  it('family contact with evidence about the brother', () => {
    expect(s.familyContacted).toBe(true);
    expect(s.familyEvidence).toContain('भाई');
  });

  it('no lender, no call count', () => {
    expect(s.lender).toBeUndefined();
    expect(s.callCount).toBeUndefined();
  });

  it('only the lender is missing', () => {
    expect(missingSlots(s)).toEqual(['lender']);
  });
});

describe('lender', () => {
  it('Devanagari name before फाइनेंस', () => {
    expect(findLender('सवेरा फाइनेंस के एजेंट ने धमकी दी')).toBe('सवेरा फाइनेंस');
    expect(findLender('सवेरा फ़ाइनेंस वालों ने')).toBe('सवेरा फाइनेंस');
  });

  it('Hinglish: "मैंने Savera Finance से loan लिया है" -> सवेरा फाइनेंस', () => {
    expect(extractSlots('मैंने Savera Finance से loan लिया है', { now }).lender).toBe('सवेरा फाइनेंस');
  });

  it('Hinglish: "savera finance wale" -> सवेरा फाइनेंस', () => {
    expect(findLender('savera finance wale baar baar call karte hain')).toBe('सवेरा फाइनेंस');
  });

  it('other lender types keep the heard name', () => {
    expect(findLender('मैंने उजाला माइक्रोफाइनेंस से लोन लिया')).toBe('उजाला माइक्रोफाइनेंस');
    expect(findLender('ग्राम बैंक का एजेंट')).toBe('ग्राम बैंक');
  });

  it('no name before the keyword -> undefined', () => {
    expect(findLender('फाइनेंस वाले ने फ़ोन किया')).toBeUndefined();
  });
});

describe('agentSaid', () => {
  it('Hinglish romanised: "agent ne kaha ki police le jayenge"', () => {
    expect(extractSlots('agent ne kaha ki police le jayenge', { now }).agentSaid).toBe('police le jayenge');
  });

  it('falls back to the clause with a threat word', () => {
    expect(extractSlots('उसने गाली दी और पड़ोसी को बता दिया', { now }).agentSaid).toBe('उसने गाली दी');
  });

  it('demo 2: no "कहा", threat clause is used', () => {
    const s = extractSlots('सवेरा फाइनेंस के एजेंट ने परसों 10 बजे फ़ोन करके धमकी दी', { now });
    expect(s.lender).toBe('सवेरा फाइनेंस');
    expect(s.datetime).toMatchObject({ date: '2026-11-27', hour: 10, ampmKnown: false });
    expect(s.agentSaid).toContain('धमकी दी');
    expect(missingSlots(s)).toEqual(['familyContacted']);
  });
});

describe('family contact', () => {
  it('Hinglish: "उसने गाली दी और पड़ोसी को बता दिया"', () => {
    const s = extractSlots('उसने गाली दी और पड़ोसी को बता दिया', { now });
    expect(s.familyContacted).toBe(true);
    expect(s.familyEvidence).toBe('पड़ोसी को बता दिया');
  });

  it('spelling variants: पडोसी, घर वालों, रिश्तेदारों', () => {
    expect(extractSlots('पडोसी को फोन किया', { now }).familyContacted).toBe(true);
    expect(extractSlots('मेरे घर वालों को फ़ोन किया', { now }).familyContacted).toBe(true);
    expect(extractSlots('रिश्तेदारों को बता देंगे बोला', { now }).familyContacted).toBe(true);
  });

  it('romanised: "mere bhai ko phone kiya"', () => {
    expect(extractSlots('mere bhai ko phone kiya', { now })).toMatchObject({ familyContacted: true });
  });

  it('negated: "भाई को फ़ोन नहीं किया" -> false', () => {
    expect(extractSlots('भाई को फ़ोन नहीं किया', { now }).familyContacted).toBe(false);
  });

  it('a family word without contact is not enough', () => {
    expect(extractSlots('मेरे पति बीमार हैं', { now }).familyContacted).toBeUndefined();
  });
});

describe('callCount', () => {
  it('Hinglish: "सुबह 7 बजे से तीन बार फ़ोन आया"', () => {
    const s = extractSlots('सुबह 7 बजे से तीन बार फ़ोन आया', { now });
    expect(s.callCount).toBe(3);
    expect(s.datetime).toMatchObject({ hour: 7, ampmKnown: true });
  });

  it('"5 बार", "तीन कॉल", "4 baar call kiya"', () => {
    expect(findCallCount('दिन में 5 बार फ़ोन किया')).toBe(5);
    expect(findCallCount('तीन कॉल आईं')).toBe(3);
    expect(findCallCount('4 baar call kiya')).toBe(4);
  });

  it('times and amounts are not counts', () => {
    expect(findCallCount('रात 10 बजे फ़ोन आया')).toBeUndefined();
    expect(findCallCount('2,000 रुपये बाकी')).toBeUndefined();
  });
});

describe('answerForSlot', () => {
  it('lender: strips fillers', () => {
    expect(answerForSlot('lender', 'सवेरा फाइनेंस', { now })).toEqual({ lender: 'सवेरा फाइनेंस' });
    expect(answerForSlot('lender', 'मैंने सवेरा फाइनेंस से लिया है', { now })).toEqual({ lender: 'सवेरा फाइनेंस' });
    expect(answerForSlot('lender', 'उजाला से लिया है', { now })).toEqual({ lender: 'उजाला' });
    expect(answerForSlot('lender', 'savera finance', { now })).toEqual({ lender: 'सवेरा फाइनेंस' });
  });

  it('datetime: past mode', () => {
    expect(answerForSlot('datetime', 'कल रात 10 बजे', { now }).datetime).toMatchObject({ date: '2026-11-28', hour: 22 });
    expect(answerForSlot('datetime', 'याद नहीं', { now })).toEqual({});
  });

  it('agentSaid: the whole answer', () => {
    expect(answerForSlot('agentSaid', 'पैसे दो वरना देख लेंगे।', { now })).toEqual({ agentSaid: 'पैसे दो वरना देख लेंगे', agentSaidQuoted: true });
    // A non-answer is not what the agent said.
    expect(answerForSlot('agentSaid', 'एजेंट ने', { now })).toEqual({});
    expect(answerForSlot('agentSaid', 'पता नहीं', { now })).toEqual({});
  });

  it('familyContacted: yes/no, family word, किसी से नहीं', () => {
    expect(answerForSlot('familyContacted', 'हाँ', { now })).toMatchObject({ familyContacted: true });
    expect(answerForSlot('familyContacted', 'नहीं', { now })).toEqual({ familyContacted: false });
    expect(answerForSlot('familyContacted', 'किसी से नहीं', { now })).toEqual({ familyContacted: false });
    expect(answerForSlot('familyContacted', 'मेरे पति को', { now })).toMatchObject({
      familyContacted: true,
      familyEvidence: 'मेरे पति को',
    });
    expect(answerForSlot('familyContacted', 'पता नहीं', { now })).toEqual({});
  });

  it('empty answer -> nothing', () => {
    expect(answerForSlot('lender', '   ', { now })).toEqual({});
  });
});

describe('missingSlots', () => {
  it('order lender, datetime, agentSaid, familyContacted', () => {
    expect(missingSlots({})).toEqual(['lender', 'datetime', 'agentSaid', 'familyContacted']);
  });

  it('datetime without an hour counts as missing', () => {
    expect(
      missingSlots({ lender: 'x', agentSaid: 'y', familyContacted: false, datetime: { date: '2026-11-28', ampmKnown: false, text: 'कल' } }),
    ).toEqual(['datetime']);
  });

  it('every required slot has a question', () => {
    expect(QUESTIONS.lender).toBe('किस कंपनी से लोन लिया है?');
    expect(Object.keys(QUESTIONS).sort()).toEqual(['agentSaid', 'datetime', 'familyContacted', 'lender']);
  });
});

describe('promises', () => {
  it('"5 तारीख तक 2,000 रुपये दे दूँगी" -> 2000 by 2026-12-05', () => {
    const p = extractPromise('5 तारीख तक 2,000 रुपये दे दूँगी', { now });
    expect(p).toMatchObject({ amount: 2000, date: '2026-12-05' });
    expect(formatPromiseHi(p!)).toBe('आपने 5 तारीख तक 2,000 रुपये देने का वादा किया।');
  });

  it('Hindi words and future कल', () => {
    expect(extractPromise('कल दो हज़ार पाँच सौ दे दूँगी', { now })).toMatchObject({ amount: 2500, date: '2026-11-30' });
  });

  it('Indian digit grouping', () => {
    expect(formatPromiseHi({ amount: 150000, date: '2026-12-10', text: '' })).toBe(
      'आपने 10 तारीख तक 1,50,000 रुपये देने का वादा किया।',
    );
    expect(formatPromiseHi({ amount: 1500, text: '' })).toBe('आपने 1,500 रुपये देने का वादा किया।');
  });

  it('nothing promised -> null', () => {
    expect(extractPromise('अभी पैसे नहीं हैं', { now })).toBeNull();
  });
});

describe('robustness', () => {
  it('never throws on odd input', () => {
    for (const t of ['', '   ', '😀🙏🔥', '।।।,,,', 'a'.repeat(50000), `${DEMO} `.repeat(200)]) {
      expect(() => extractSlots(t, { now })).not.toThrow();
      expect(() => extractPromise(t, { now })).not.toThrow();
      expect(() => answerForSlot('familyContacted', t, { now })).not.toThrow();
    }
  });

  it('splitClauses keeps "2,000" intact', () => {
    expect(splitClauses('EMI 2,000 है, और कुछ नहीं')).toEqual(['EMI 2,000 है', 'कुछ नहीं']);
  });
});

describe('her framing is not quoted as what happened', () => {
  it.each([
    ['मेरी जो शिकायत थी जिसमें एजेंट ने मुझे 10:00 बजे फोन कर कर कल धमकी दी थी वह शिकायत मुझे दर्ज करानी है', 'एजेंट ने मुझे 10:00 बजे फोन कर कर कल धमकी दी थी'],
    ['मुझे शिकायत करनी है कि एजेंट ने कल रात धमकी दी', 'एजेंट ने कल रात धमकी दी'],
    ['एजेंट ने धमकी दी, शिकायत दर्ज करनी है', 'एजेंट ने धमकी दी'],
  ])('%s', (said, expected) => {
    expect(findAgentWords(said)).toEqual({ text: expected, quoted: false });
  });

  it('her quoted words of the agent are untouched', () => {
    expect(findAgentWords('कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे')).toEqual({
      text: 'घर आकर सबके सामने बेइज़्ज़ती करेंगे',
      quoted: true,
    });
  });
});
