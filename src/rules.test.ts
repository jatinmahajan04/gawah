import { describe, expect, it } from 'vitest';
import type { ParsedDateTime, RuleResult } from './types';
import { RULE_TEXT, brokenRules, checkRules } from './rules';
import { extractSlots } from './parse/slots';

const at = (hour: number, minute = 0): ParsedDateTime => ({ date: '2026-11-28', hour, minute, ampmKnown: true, text: '' });
const status = (r: RuleResult[]) => r.map((x) => x.status);

describe('checkRules shape', () => {
  it('always 4 results with ids 1..4 and titles', () => {
    const r = checkRules({ transcript: '' });
    expect(r.map((x) => x.id)).toEqual([1, 2, 3, 4]);
    expect(r[0].titleHi).toBe(RULE_TEXT[1].hi);
    expect(r[3].titleEn).toBe(RULE_TEXT[4].en);
    expect(status(r)).toEqual(['unsure', 'pass', 'pass', 'unsure']);
  });
});

describe('rule 1: calling hours', () => {
  // Microfinance (the default): 9 am to 6 pm.
  it.each([
    [8, 59, 'fail'],
    [9, 0, 'pass'],
    [11, 0, 'pass'],
    [14, 0, 'pass'],
    [18, 0, 'pass'],
    [18, 1, 'fail'],
    [18, 30, 'fail'],
    [21, 15, 'fail'],
    [0, 30, 'fail'],
  ])('microfinance %d:%d -> %s', (h, m, expected) => {
    expect(checkRules({ datetime: at(h, m), transcript: '' })[0].status).toBe(expected);
  });

  // Other loans (12 Aug 2022 circular): 8 am to 7 pm.
  it.each([
    [7, 59, 'fail'],
    [8, 0, 'pass'],
    [18, 30, 'pass'],
    [19, 0, 'pass'],
    [19, 1, 'fail'],
  ])('other loan %d:%d -> %s', (h, m, expected) => {
    expect(checkRules({ datetime: at(h, m), transcript: '', loanType: 'other' })[0].status).toBe(expected);
  });

  it('names the rulebook window in the rule title', () => {
    expect(checkRules({ datetime: at(20, 0), transcript: '' })[0].titleHi).toContain('शाम 6 बजे');
    expect(checkRules({ datetime: at(20, 0), transcript: '', loanType: 'other' })[0].titleHi).toContain('शाम 7 बजे');
  });

  it('unsure when am/pm unknown or no hour', () => {
    expect(checkRules({ datetime: { hour: 10, ampmKnown: false, text: '10 बजे' }, transcript: '' })[0].status).toBe('unsure');
    expect(checkRules({ datetime: { date: '2026-11-28', ampmKnown: false, text: 'कल' }, transcript: '' })[0].status).toBe('unsure');
  });
});

describe('rule 2: threats', () => {
  it.each([
    'घर आकर सबके सामने बेइज़्ज़ती करेंगे',
    'बेइज्जती करेंगे',
    'धमकी दी',
    'उठा लेंगे',
    'पुलिस बुलाएंगे',
    'गाली दी',
    'मारेंगे',
    'घर आएंगे',
    'घर आयेंगे',
    'जेल भेज देंगे',
    'देख लेंगे',
    'agent ne kaha ki police le jayenge',
    'usne dhamki di',
    'bahut gaali di',
  ])('fails on "%s"', (t) => {
    const r = checkRules({ transcript: t })[1];
    expect(r.status).toBe('fail');
    expect(r.evidence).toBe(t);
  });

  it('evidence is the matched clause only', () => {
    const r = checkRules({ transcript: 'EMI बाकी है। पैसे दो वरना पुलिस आएगी, ठीक है' })[1];
    expect(r.evidence).toBe('पैसे दो वरना पुलिस आएगी');
  });
});

describe('rule 3: family contact', () => {
  it.each(['भाई को बता देंगे', 'पति को फ़ोन किया', 'पड़ोसी से पूछा', 'पडोसी को बोला', 'घरवाले', 'घर वालों को बताया', 'रिश्तेदारों को फ़ोन', 'सबको बता देंगे', 'bhai ko phone kiya'])(
    'fails on "%s"',
    (t) => {
      expect(checkRules({ transcript: t })[2].status).toBe('fail');
    },
  );

  it('familyContacted true -> fail with its evidence; false -> pass', () => {
    expect(checkRules({ transcript: '', familyContacted: true, familyEvidence: 'भाई को फ़ोन किया' })[2]).toMatchObject({
      status: 'fail',
      evidence: 'भाई को फ़ोन किया',
    });
    expect(checkRules({ transcript: 'मेरे पति घर पर थे', familyContacted: false })[2].status).toBe('pass');
  });

  it('"घर आकर" alone is not family contact', () => {
    expect(checkRules({ transcript: 'घर आकर बात करेंगे' })[2].status).toBe('pass');
  });
});

describe('rule 4: repeated calls', () => {
  it('only judged when a count is known', () => {
    expect(checkRules({ transcript: '' })[3].status).toBe('unsure');
    expect(checkRules({ transcript: '', callCount: 2 })[3].status).toBe('pass');
    expect(checkRules({ transcript: '', callCount: 3 })[3].status).toBe('fail');
    expect(checkRules({ transcript: '', callCount: 7 })[3].status).toBe('fail');
  });
});

describe('the demo complaint', () => {
  it('rules 1, 2, 3 fail, rule 4 unsure', () => {
    const t = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';
    const s = extractSlots(t, { now: new Date(2026, 10, 29, 12) });
    const r = checkRules({ ...s, transcript: t });
    expect(status(r)).toEqual(['fail', 'fail', 'fail', 'unsure']);
    expect(r[1].evidence).toContain('बेइज़्ज़ती');
    expect(r[2].evidence).toContain('भाई');
  });

  it('Hinglish with count: "सुबह 7 बजे से तीन बार फ़ोन आया" -> rules 1 and 4 fail', () => {
    const t = 'सुबह 7 बजे से तीन बार फ़ोन आया';
    const s = extractSlots(t, { now: new Date(2026, 10, 29, 12) });
    expect(status(checkRules({ ...s, transcript: t }))).toEqual(['fail', 'pass', 'pass', 'fail']);
  });
});

describe('call scripts', () => {
  it('A (11:00 am): no rule fails', () => {
    const r = checkRules({ datetime: at(11), transcript: 'आपकी EMI 2,000 रुपये बाकी है। कब तक जमा करेंगी?' });
    expect(brokenRules(r)).toEqual([]);
  });

  it('B (9:15 pm): rules 1 and 2 fail, 3 passes', () => {
    const r = checkRules({ datetime: at(21, 15), transcript: 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।' });
    expect(brokenRules(r).map((x) => x.id)).toEqual([1, 2]);
    expect(r[2].status).toBe('pass');
    expect(r[1].evidence).toBe('पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे');
  });

  it('C (2:00 pm): only rule 3 fails', () => {
    const r = checkRules({ datetime: at(14), transcript: 'आपके भाई को बता देंगे कि आपने लोन नहीं चुकाया।' });
    expect(brokenRules(r).map((x) => x.id)).toEqual([3]);
  });
});

describe('robustness', () => {
  it('never throws', () => {
    expect(() => checkRules({ transcript: '😀'.repeat(10000) })).not.toThrow();
    expect(() => checkRules(undefined as never)).not.toThrow();
    expect(brokenRules(undefined as never)).toEqual([]);
  });
});
