import { describe, expect, it } from 'vitest';
import { formatDateTimeEn, formatDateTimeHi, parseDateTime } from './datetime';
import { datetimeQuestion, extractSlots, missingSlots, saysDontKnow } from './slots';

// Saturday 12 Dec 2026.
const now = new Date(2026, 11, 12, 15, 0);
const past = (t: string) => parseDateTime(t, { now, mode: 'past' });
const future = (t: string) => parseDateTime(t, { now, mode: 'future' });

describe('relative days, complaint (past)', () => {
  it.each([
    ['10 दिन पहले एजेंट ने धमकी दी', '2026-12-02', false],
    ['दस दिन पहले कॉल आया था', '2026-12-02', false],
    ['हमें 10 दिन पहले एक कॉल आया था, एजेंट ने गाली दी', '2026-12-02', false],
    ['we got a call 10 days back', '2026-12-02', false],
    ['10 din pehle call aaya', '2026-12-02', false],
    ['3 days ago agent ne dhamki di', '2026-12-09', false],
    ['10 दिन हो गए, एजेंट ने फ़ोन किया था', '2026-12-02', false],
    ['दो हफ्ते पहले', '2026-11-28', true],
    ['एक हफ़्ता पहले', '2026-12-05', true],
    ['एक महीने पहले', '2026-11-12', true],
    ['पिछले हफ्ते', '2026-12-05', true],
    ['पिछले महीने', '2026-11-12', true],
    ['last week', '2026-12-05', true],
    ['दो-तीन दिन पहले', '2026-12-09', true],
  ])('%s -> %s', (t, date, approx) => {
    const dt = past(t)!;
    expect(dt.date).toBe(date);
    expect(Boolean(dt.approx)).toBe(approx);
  });

  it('पिछले सोमवार is the most recent Monday', () => {
    expect(past('पिछले सोमवार रात को फ़ोन आया')?.date).toBe('2026-12-07');
  });

  it('a number before दिन/हफ्ते is a day count, never a clock time', () => {
    expect(past('10 दिन पहले एजेंट ने धमकी दी')?.hour).toBeUndefined();
    expect(past('दो हफ्ते पहले')?.hour).toBeUndefined();
  });

  it('keeps a time said with a relative day', () => {
    expect(past('10 दिन पहले रात 9 बजे फ़ोन आया')).toMatchObject({ date: '2026-12-02', hour: 21, ampmKnown: true });
    expect(past('पिछले हफ्ते शाम 7 बजे')).toMatchObject({ date: '2026-12-05', hour: 19, approx: true });
  });

  it('"10 दिन से" is ongoing since that day', () => {
    expect(past('10 दिन से रोज़ फ़ोन आ रहा है')).toMatchObject({ date: '2026-12-02', ongoing: true });
  });

  it('"10 दिन में" in a complaint is a span, not a date', () => {
    expect(past('10 दिन में 5 बार फ़ोन आया')?.date).toBeUndefined();
  });
});

describe('relative days, promise (future)', () => {
  it.each([
    ['10 दिन बाद दे दूँगी', '2026-12-22'],
    ['2 हफ्ते में दे दूँगी', '2026-12-26'],
    ['अगले महीने दे दूँगी', '2027-01-12'],
    ['अगले सोमवार', '2026-12-14'],
  ])('%s -> %s', (t, date) => {
    expect(future(t)?.date).toBe(date);
  });
});

describe('read-back wording', () => {
  it('keeps her words and states the worked-out date', () => {
    expect(formatDateTimeHi(past('10 दिन पहले रात 9 बजे')!)).toBe('10 दिन पहले, यानी 2 दिसंबर रात 9 बजे');
    expect(formatDateTimeHi(past('पिछले हफ्ते रात 9 बजे')!)).toBe('पिछले हफ्ते, लगभग 5 दिसंबर रात 9 बजे');
    expect(formatDateTimeHi(past('10 दिन से')!)).toBe('10 दिन से, यानी 2 दिसंबर से');
  });
  it('English letter says about / since', () => {
    expect(formatDateTimeEn(past('पिछले हफ्ते')!)).toBe('about 5 December 2026');
    expect(formatDateTimeEn(past('10 दिन से')!)).toBe('since 2 December 2026 (ongoing)');
  });
});

describe('gaps are asked, not filled', () => {
  it('a time without a day keeps the field open and asks for the day', () => {
    const s = extractSlots('सवेरा फाइनेंस के एजेंट ने रात 9 बजे धमकी दी', { now });
    expect(missingSlots(s)).toContain('datetime');
    expect(datetimeQuestion(s.datetime)).toBe('किस दिन की बात है?');
  });
  it('a day without a time asks for the time', () => {
    expect(datetimeQuestion(past('10 दिन पहले')!)).toBe('फ़ोन कितने बजे आया था?');
  });
  it('recognises "I don\'t remember"', () => {
    expect(saysDontKnow('याद नहीं')).toBe(true);
    expect(saysDontKnow('पता नहीं कौन सा दिन था')).toBe(true);
    expect(saysDontKnow('कल रात')).toBe(false);
  });
});
