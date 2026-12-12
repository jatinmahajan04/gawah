import { describe, expect, it } from 'vitest';
import type { CallLine, RuleResult, Slots } from './types';
import { buildComplaint, makeRef, readBackText } from './complaint';
import { checkRules } from './rules';
import { extractSlots } from './parse/slots';

const now = new Date(2026, 10, 29, 12, 0);
const DEMO =
  'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';

function demo(): { slots: Slots; rules: RuleResult[] } {
  const slots = { ...extractSlots(DEMO, { now }), lender: 'सवेरा फाइनेंस' };
  return { slots, rules: checkRules({ ...slots, transcript: DEMO }) };
}

describe('readBackText', () => {
  it('the demo read-back', () => {
    const { slots, rules } = demo();
    expect(readBackText(slots, rules)).toBe(
      'आपकी शिकायत: 28 नवंबर रात 10 बजे, सवेरा फाइनेंस के एजेंट ने कहा, "घर आकर सबके सामने बेइज़्ज़ती करेंगे"। घर-परिवार के बारे में आपने बताया, "मेरे भाई को भी फ़ोन किया"। यह RBI के तीन नियमों के ख़िलाफ़ है: शाम 6 बजे के बाद फ़ोन, धमकी या बेइज़्ज़ती और घरवालों या पड़ोसियों से संपर्क। भेज दूँ?',
    );
  });

  it('one broken rule uses the singular', () => {
    const slots: Slots = { lender: 'सवेरा फाइनेंस', datetime: { date: '2026-11-28', hour: 21, minute: 15, ampmKnown: true, text: '' } };
    const rules = checkRules({ ...slots, transcript: 'आपकी EMI बाकी है' });
    expect(readBackText(slots, rules)).toBe(
      'आपकी शिकायत: 28 नवंबर रात 9:15 बजे, सवेरा फाइनेंस के एजेंट ने फ़ोन किया। यह RBI के एक नियम के ख़िलाफ़ है: शाम 6 बजे के बाद फ़ोन। भेज दूँ?',
    );
  });

  it('family relation defaults to घरवालों', () => {
    const slots: Slots = { lender: 'सवेरा फाइनेंस', familyContacted: true };
    const rules = checkRules({ ...slots, transcript: '' });
    expect(readBackText(slots, rules)).toContain('आपने बताया कि घर या पड़ोस में किसी से बात की गई');
  });

  it('call C: telling the brother is a threat to tell, not a call', () => {
    const slots: Slots = {
      lender: 'सवेरा फाइनेंस',
      datetime: { date: '2026-11-29', hour: 14, minute: 0, ampmKnown: true, text: '' },
      agentSaid: 'आपके भाई को बता देंगे कि आपने लोन नहीं चुकाया।',
      agentSaidQuoted: true,
    };
    const rules = checkRules({ ...slots, transcript: 'आपके भाई को बता देंगे कि आपने लोन नहीं चुकाया।' });
    expect(readBackText(slots, rules)).toBe(
      'आपकी शिकायत: 29 नवंबर दोपहर 2 बजे, सवेरा फाइनेंस के एजेंट ने कहा, "आपके भाई को बता देंगे कि आपने लोन नहीं चुकाया"। यह RBI के एक नियम के ख़िलाफ़ है: घरवालों या पड़ोसियों से संपर्क। भेज दूँ?',
    );
  });

  it('Hinglish: "उसने गाली दी और पड़ोसी को बता दिया" -> two rules, पड़ोसी', () => {
    const t = 'उसने गाली दी और पड़ोसी को बता दिया';
    const slots = { ...extractSlots(t, { now }), lender: 'सवेरा फाइनेंस' };
    const text = readBackText(slots, checkRules({ ...slots, transcript: t }));
    expect(text).toContain('आपने बताया, "उसने गाली दी"। घर-परिवार के बारे में आपने बताया, "पड़ोसी को बता दिया"। यह RBI के दो नियमों के ख़िलाफ़ है: धमकी या बेइज़्ज़ती और घरवालों या पड़ोसियों से संपर्क');
    expect(text).toContain('दो नियमों के ख़िलाफ़');
  });

  it('no broken rule says so plainly', () => {
    const slots: Slots = { lender: 'सवेरा फाइनेंस', datetime: { hour: 11, minute: 0, ampmKnown: true, text: '' } };
    const rules = checkRules({ ...slots, familyContacted: false, transcript: 'EMI बाकी है' });
    expect(readBackText(slots, rules)).toMatch(/इसमें RBI का कोई नियम टूटा हुआ नहीं दिखता। फिर भी रिकॉर्ड सहेज दूँ\?$/);
  });
});

describe('makeRef', () => {
  it('GW-YYYYMMDD-NNN', () => {
    expect(makeRef(now, 1)).toBe('GW-20261129-001');
    expect(makeRef(now, 12)).toBe('GW-20261129-012');
  });
});

describe('buildComplaint', () => {
  const evidence: CallLine[] = [
    { speaker: 'gawah', text: 'यह कॉल ग्राहक की ओर से गवाह द्वारा रिकॉर्ड की जा रही है।', at: new Date(2026, 10, 28, 21, 15).toISOString() },
    { speaker: 'lender', text: 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।', at: new Date(2026, 10, 28, 21, 15, 10).toISOString() },
    { speaker: 'borrower', text: 'मैं 5 तारीख तक 2,000 रुपये दे दूँगी', at: new Date(2026, 10, 28, 21, 15, 30).toISOString() },
  ];

  it('spoken complaint, sent', () => {
    const { slots, rules } = demo();
    const c = buildComplaint({ slots, rules, now, seq: 1, source: 'spoken', status: 'भेजी गई (डेमो)' });
    expect(c.ref).toBe('GW-20261129-001');
    expect(c.status).toBe('भेजी गई (डेमो)');
    expect(c.source).toBe('spoken');
    expect(c.createdAt).toBe(now.toISOString());
    expect(c.evidence).toBeUndefined();

    for (const letter of [c.letterHi, c.letterEn]) {
      expect(letter).toContain('सवेरा फाइनेंस');
      expect(letter).toContain('GW-20261129-001');
      expect(letter).toContain('घर आकर सबके सामने बेइज़्ज़ती करेंगे');
      expect(letter).toContain('मेरे भाई को भी फ़ोन किया');
      expect(letter).toContain('Demo prototype: this complaint was not actually sent.');
    }
    expect(c.letterHi).toContain('माइक्रोफाइनेंस लोन की वसूली');
    expect(c.letterHi).toContain('28 नवंबर रात 10 बजे');
    expect(c.letterEn).toContain('Regulatory Framework for Microfinance Loans, 2022');
    expect(c.letterEn).toContain('28 November 2026, 10:00 pm');
    expect(c.letterEn).toContain('No calls before 9:00 am or after 6:00 pm (microfinance loans)');
    expect(c.letterEn).toContain('Status: Sent (demo)');
    // Straight to the regulator; the lender is not addressed and is told nothing.
    expect(c.letterEn).toContain('The RBI Ombudsman');
    expect(c.letterHi).toContain('RBI लोकपाल');
    expect(c.letterEn).toContain('the lender has not been told about this complaint or my identity');
    expect(c.letterEn).not.toContain('Grievance Redressal Officer');
    expect(c.letterEn).toContain('a complaint must first go to the lender');
  });

  it('call complaint attaches the transcript', () => {
    const slots: Slots = {
      lender: 'सवेरा फाइनेंस',
      datetime: { date: '2026-11-28', hour: 21, minute: 15, ampmKnown: true, text: '' },
      agentSaid: evidence[1].text,
    };
    const rules = checkRules({ ...slots, transcript: evidence[1].text });
    const c = buildComplaint({ slots, rules, now, seq: 2, source: 'call', evidence, status: 'सहेजी गई' });
    expect(c.ref).toBe('GW-20261129-002');
    expect(c.status).toBe('सहेजी गई');
    expect(c.evidence).toEqual(evidence);
    expect(c.letterHi).toContain('[21:15] एजेंट: पैसे नहीं दिए तो');
    expect(c.letterEn).toContain('[21:15] Agent: पैसे नहीं दिए तो');
    expect(c.letterEn).toContain('Borrower: मैं 5 तारीख तक 2,000 रुपये दे दूँगी');
    expect(c.letterEn).toContain('Status: Saved');
  });

  it('missing fields still give a letter', () => {
    const c = buildComplaint({ slots: {}, rules: checkRules({ transcript: '' }), now, seq: 3, source: 'spoken', status: 'सहेजी गई' });
    expect(c.letterEn).toContain('(lender name not stated)');
    expect(c.letterEn).toContain('No breach of the RBI rules on the conduct of recovery for microfinance loans');
  });
});
