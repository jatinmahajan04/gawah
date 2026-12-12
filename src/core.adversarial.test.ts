// Adversarial cases: what Chrome hi-IN recognition really produces from a rural Hindi speaker.
import { describe, expect, it } from 'vitest';
import { extractNumbers, parseNumber } from './parse/numbers';
import { formatDateTimeHi, parseDateTime, parsePeriodAnswer } from './parse/datetime';
import { answerForSlot, extractPromise, extractSlots, findCallCount, missingSlots } from './parse/slots';
import { parseYesNo } from './parse/yesno';
import { brokenRules, checkRules } from './rules';
import { readBackText } from './complaint';
import { answerQuestion } from './store';
import type { Complaint, StoreData } from './types';

// 2026-11-29 is a Sunday.
const now = new Date(2026, 10, 29, 11, 0);
const past = (t: string) => parseDateTime(t, { now, mode: 'past' });
const future = (t: string) => parseDateTime(t, { now, mode: 'future' });
const hm = (t: string) => {
  const d = past(t);
  return d && { hour: d.hour, minute: d.minute, ampmKnown: d.ampmKnown };
};
const statuses = (t: string, extra: Partial<Parameters<typeof checkRules>[0]> = {}) => {
  const s = extractSlots(t, { now });
  return checkRules({ ...s, ...extra, transcript: t }).map((r) => r.status);
};

describe('numbers as recognised', () => {
  it('reads 2000 / 2,000 / २,००० / दो हजार / दो हज़ार the same', () => {
    for (const t of ['2000', '2,000 रुपये', '२,०००', 'दो हजार', 'दो हज़ार रुपए।', '₹2,000']) expect(parseNumber(t)).toBe(2000);
  });
  it('handles fractions with and without nukta', () => {
    expect(parseNumber('डेढ़ हजार')).toBe(1500);
    expect(parseNumber('डेढ हजार')).toBe(1500);
    expect(parseNumber('साढे तीन सौ')).toBe(350);
    expect(parseNumber('पाँच सौ')).toBe(parseNumber('पांच सौ'));
    expect(parseNumber('1,50,000')).toBe(150000);
  });
  it('keeps comma-separated amounts apart', () => {
    expect(extractNumbers('डेढ़ हज़ार, ढाई सौ').map((n) => n.value)).toEqual([1500, 250]);
  });
});

describe('datetime variants', () => {
  it('रात 12 बजे is midnight', () => expect(hm('रात 12 बजे')).toEqual({ hour: 0, minute: 0, ampmKnown: true }));
  it('सुबह 7:30', () => expect(hm('सुबह 7:30')).toEqual({ hour: 7, minute: 30, ampmKnown: true }));
  it('शाम सात बजे', () => expect(hm('शाम सात बजे')).toEqual({ hour: 19, minute: 0, ampmKnown: true }));
  it('9:15 बजे रात (part of day after the time)', () =>
    expect(hm('9:15 बजे रात')).toEqual({ hour: 21, minute: 15, ampmKnown: true }));
  it('2 बजे दोपहर / दो बजे दोपहर को', () => {
    expect(hm('2 बजे दोपहर')).toEqual({ hour: 14, minute: 0, ampmKnown: true });
    expect(hm('दो बजे दोपहर को')).toEqual({ hour: 14, minute: 0, ampmKnown: true });
  });
  it('रात के / रात को / रात में 10 बजे, with danda', () => {
    for (const t of ['रात के 10 बजे', 'रात को दस बजे।', 'रात में 10 बजे', 'रात मे 10 बजे', '10 बजे रात को', 'रात करीब 10 बजे'])
      expect(hm(t)).toEqual({ hour: 22, minute: 0, ampmKnown: true });
  });
  it('साढ़े / सवा / पौने with a part of day', () => {
    expect(hm('रात के साढ़े दस बजे')).toEqual({ hour: 22, minute: 30, ampmKnown: true });
    expect(hm('सवा आठ बजे रात')).toEqual({ hour: 20, minute: 15, ampmKnown: true });
    expect(hm('पौने सात बजे शाम')).toEqual({ hour: 18, minute: 45, ampmKnown: true });
  });
  it('"9 बज के 15 मिनट" (बजकर split in two) keeps the minutes', () =>
    expect(hm('रात 9 बज के 15 मिनट')).toEqual({ hour: 21, minute: 15, ampmKnown: true }));
  it('"10 बजे" / "दस बजे" alone needs the सुबह या रात question', () => {
    expect(hm('10 बजे')).toEqual({ hour: 10, minute: 0, ampmKnown: false });
    expect(hm('दस बजे')).toEqual({ hour: 10, minute: 0, ampmKnown: false });
  });
  it('कल is yesterday for complaints and tomorrow for promises', () => {
    expect(past('कल')?.date).toBe('2026-11-28');
    expect(future('कल')?.date).toBe('2026-11-30');
  });
  it('पिछले सोमवार is the 23rd (not tomorrow)', () => expect(past('पिछले सोमवार')?.date).toBe('2026-11-23'));
  it('"रात दो एजेंट आए" is a head count, not 2 am', () => {
    const d = past('कल रात दो एजेंट आए');
    expect(d?.date).toBe('2026-11-28');
    expect(d?.hour).toBeUndefined();
  });
  it('period answers with postpositions and corrections', () => {
    expect(parsePeriodAnswer('रात को')).toBe('night');
    expect(parsePeriodAnswer('सुबह के')).toBe('morning');
    expect(parsePeriodAnswer('सुबह नहीं, रात')).toBe('night');
    expect(parsePeriodAnswer('पता नहीं')).toBeNull();
  });
});

describe('yes / no from real speech', () => {
  it('chandrabindu, anusvara, danda and जी all read as yes', () => {
    for (const t of ['हाँ', 'हां', 'हाँ।', 'हां जी', 'जी हाँ', 'हांजी', 'ठीक है', 'हाँ, भेज दो', 'Ok.']) expect(parseYesNo(t)).toBe('yes');
  });
  it('पता नहीं / नहीं पता / बाद में बताऊंगी are not yes and not no', () => {
    for (const t of ['पता नहीं', 'नहीं पता', 'बाद में बताऊंगी', 'हाँ मुझे नहीं पता']) expect(parseYesNo(t)).toBeNull();
  });
  it('"हाँ नहीं" contradictions stay null', () => {
    expect(parseYesNo('हाँ नहीं')).toBeNull();
    expect(parseYesNo('नहीं हाँ')).toBeNull();
    expect(parseYesNo([{ transcript: 'हां', confidence: 0.9 }, { transcript: 'ना', confidence: 0.4 }])).toBeNull();
  });
  it('"मत भेजो" / "नहीं, मत भेजो" / "नहीं भेजो" are no', () => {
    for (const t of ['मत भेजो', 'नहीं, मत भेजो', 'नहीं भेजो', 'जी नहीं', 'सही नहीं है']) expect(parseYesNo(t)).toBe('no');
  });
  it('a tag "ना" is emphasis ("भेज दो ना") but "ना" alone is no', () => {
    expect(parseYesNo('हाँ भेज दो ना')).toBe('yes');
    expect(parseYesNo('ना')).toBe('no');
    expect(parseYesNo('ना ना')).toBe('no');
  });
  it('"हां लेकिन पहले सुनाओ" is a hedge, not a go-ahead', () => expect(parseYesNo('हां लेकिन पहले सुनाओ')).toBeNull());
});

describe('lender answers', () => {
  const lender = (t: string) => answerForSlot('lender', t, { now }).lender;
  it('strips fillers and normalises spellings to सवेरा फाइनेंस', () => {
    for (const t of ['सवेरा फाइनेंस से लिया है', 'मैंने सवेरा फाइनेंस से लोन लिया था', 'savera finance', 'Savera Finance से', 'सवेरा फायनेंस', 'सवेरा फ़ाइनेंस वालों से।'])
      expect(lender(t)).toBe('सवेरा फाइनेंस');
  });
  it('"पता नहीं" / "याद नहीं" is not a lender name', () => {
    expect(answerForSlot('lender', 'पता नहीं', { now })).toEqual({});
    expect(answerForSlot('lender', 'याद नहीं, भूल गई', { now })).toEqual({});
  });
  it('time or day words before the name are not part of it', () => {
    for (const t of ['कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने फोन किया', 'आज सुबह सवेरा फाइनेंस वाले ने', 'कल सवेरा फाइनेंस वाले आए', 'परसों savera finance का agent', '9:15 बजे सवेरा फायनेंस'])
      expect(extractSlots(t, { now }).lender).toBe('सवेरा फाइनेंस');
  });
});

describe('slots, rules and read-back', () => {
  it('number words for count: "चार बार फ़ोन" breaks rule 4', () => {
    expect(findCallCount('चार बार फ़ोन किया')).toBe(4);
    expect(findCallCount('दो-तीन बार फोन किया')).toBe(3);
    expect(findCallCount('कई बार फोन किया')).toBeUndefined();
    expect(statuses('आज चार बार फोन आया')[3]).toBe('fail');
  });
  it('a complaint with no rule broken offers to save plainly', () => {
    const t = 'सवेरा फाइनेंस वाले ने कल दोपहर 2 बजे फ़ोन करके EMI के बारे में पूछा';
    const s = extractSlots(t, { now });
    expect(s.lender).toBe('सवेरा फाइनेंस');
    expect(s.datetime).toMatchObject({ date: '2026-11-28', hour: 14, ampmKnown: true });
    const rules = checkRules({ ...s, familyContacted: false, callCount: 1, transcript: t });
    expect(brokenRules(rules)).toEqual([]);
    const rb = readBackText(s, rules);
    expect(rb).toContain('इसमें RBI का कोई नियम टूटा हुआ नहीं दिखता। फिर भी रिकॉर्ड सहेज दूँ?');
    expect(rb).not.toContain('भेज दूँ');
  });
  it('the demo sentence with Latin "agent" and spelling variants', () => {
    const t = 'कल रात 10 बजे सवेरा फायनेंस के agent ने फोन किया और धमकी दी कि घर आकर बेइज्जती करेंगे और मेरे भाई को भी फोन किया';
    const s = extractSlots(t, { now });
    const rules = checkRules({ ...s, transcript: t });
    expect(readBackText(s, rules)).toBe(
      'आपकी शिकायत: 28 नवंबर रात 10 बजे, सवेरा फाइनेंस के एजेंट ने कहा, "घर आकर बेइज्जती करेंगे"। घर-परिवार के बारे में आपने बताया, "मेरे भाई को भी फोन किया"। यह RBI के तीन नियमों के ख़िलाफ़ है: शाम 6 बजे के बाद फ़ोन, धमकी या बेइज़्ज़ती और घरवालों या पड़ोसियों से संपर्क। भेज दूँ?',
    );
  });
  it('microfinance: 18:00 passes, शाम सात बजे and सुबह 7:30 fail rule 1', () => {
    expect(statuses('कल शाम छह बजे ईएमआई के लिए फोन आया')[0]).toBe('pass');
    expect(statuses('कल शाम सात बजे ईएमआई के लिए फोन आया')[0]).toBe('fail');
    expect(statuses('कल शाम 6:01 बजे फोन आया')[0]).toBe('fail');
    expect(statuses('सुबह 7:30 फोन आया')[0]).toBe('fail');
    expect(statuses('रात 12 बजे फोन आया')[0]).toBe('fail');
  });
  it('a credit card or personal loan switches to the 8 am to 7 pm rulebook', () => {
    expect(statuses('क्रेडिट कार्ड वाले ने कल शाम 6:30 बजे फोन किया')[0]).toBe('pass');
    expect(statuses('पर्सनल लोन के लिए कल शाम 7:01 बजे फोन आया')[0]).toBe('fail');
    expect(statuses('ग्रुप लोन वाले ने कल शाम 6:30 बजे फोन किया')[0]).toBe('fail');
  });
  it('a denied threat ("कोई धमकी नहीं दी", "गाली नहीं दी") does not break rule 2', () => {
    expect(statuses('उसने कोई धमकी नहीं दी, बस पैसे मांगे')[1]).toBe('pass');
    expect(statuses('गाली नहीं दी')[1]).toBe('pass');
    expect(statuses('पैसे दो नहीं तो पुलिस आएगी')[1]).toBe('fail');
    expect(statuses('धमकी दी कि पैसे नहीं दिए तो उठा लेंगे')[1]).toBe('fail');
  });
  it('"भाई साहब" / "बहन जी" as a form of address is not family contact', () => {
    expect(statuses('उसने कहा कि भाई साहब पैसे जल्दी दो')[2]).toBe('pass');
    expect(statuses('बहन जी पैसे जल्दी जमा करो')[2]).toBe('pass');
    expect(statuses('मेरे भाई साहब को फोन किया')[2]).toBe('fail');
  });
  it('family answers: "नहीं, किसी को नहीं" false, "पता नहीं" unknown', () => {
    expect(answerForSlot('familyContacted', 'नहीं, किसी को नहीं', { now })).toEqual({ familyContacted: false });
    expect(answerForSlot('familyContacted', 'पता नहीं', { now })).toEqual({});
    expect(answerForSlot('familyContacted', 'हाँ, भाई को फ़ोन किया', { now }).familyContacted).toBe(true);
  });
  it('read-back uses आपकी for feminine relations', () => {
    const t = 'सवेरा फाइनेंस वाले ने मेरी सास को फोन किया';
    const s = extractSlots(t, { now });
    expect(readBackText(s, checkRules({ ...s, transcript: t }))).toContain('"सवेरा फाइनेंस वाले ने मेरी सास को फोन किया"');
  });
  it('an ambiguous "10 बजे" leaves rule 1 unsure; with no day, the day is still asked', () => {
    const s = extractSlots('सवेरा फाइनेंस वाले ने 10 बजे फ़ोन किया', { now });
    expect(s.datetime?.ampmKnown).toBe(false);
    expect(missingSlots(s)).toContain('datetime');
    expect(missingSlots(extractSlots('सवेरा फाइनेंस वाले ने कल 10 बजे फ़ोन किया', { now }))).not.toContain('datetime');
    expect(checkRules({ ...s, transcript: '' })[0].status).toBe('unsure');
    expect(formatDateTimeHi(s.datetime!)).toBe('10 बजे');
  });
  it('promise with Hindi words and future कल', () => {
    expect(extractPromise('अगले सोमवार तक दो हजार दे दूंगी', { now })).toMatchObject({ amount: 2000, date: '2026-11-30' });
    expect(extractPromise('कल 500 दे दूंगी', { now })).toMatchObject({ amount: 500, date: '2026-11-30' });
  });
});

describe('answerQuestion', () => {
  const promise = { id: 'p1', amount: 2000, date: '2026-12-05', text: '5 तारीख तक 2,000', confirmed: true, createdAt: '2026-11-29T10:00:00Z' };
  const data: StoreData = { complaints: [], calls: [], promises: [promise] };
  it('"वायदा" spelling reads the promise', () =>
    expect(answerQuestion('मैंने क्या वायदा किया था', data)).toBe('आपने 5 तारीख तक 2,000 रुपये देने का वादा किया।'));
  it('an unrelated "फ़ोन" question is not answered with call counts', () =>
    expect(answerQuestion('मेरा फ़ोन नंबर क्या है', data)).toBe('यह मेरे पास नहीं है।'));
  it('counts only sent complaints, with danda-free recognition', () => {
    const c = (n: number): Complaint => ({
      ref: `GW-20261129-00${n}`, createdAt: `2026-11-29T0${n}:00:00Z`, slots: { lender: 'सवेरा फाइनेंस' }, rules: [],
      status: 'भेजी गई (डेमो)', letterHi: '', letterEn: '', source: 'spoken',
    });
    expect(answerQuestion('कितनी शिकायतें भेजी', { ...data, complaints: [c(1), c(2)] })).toMatch(/^आपने 2 शिकायतें भेजी हैं।/);
  });
});
