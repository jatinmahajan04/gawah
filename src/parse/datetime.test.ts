import { describe, expect, it } from 'vitest';
import {
  applyPeriod,
  formatDateTimeHi,
  mergeDateTime,
  parseDateTime,
  parsePeriodAnswer,
  toLocalISO,
  ymd,
} from './datetime';

// Sunday 29 November 2026, noon local time.
const now = new Date(2026, 10, 29, 12, 0);
const past = (t: string) => parseDateTime(t, { now, mode: 'past' });
const future = (t: string) => parseDateTime(t, { now, mode: 'future' });

describe('parseDateTime: days', () => {
  it('आज = today', () => {
    expect(past('आज सुबह')?.date).toBe('2026-11-29');
  });

  it('कल / परसों are past in complaint mode, future in promise mode', () => {
    expect(past('कल')?.date).toBe('2026-11-28');
    expect(past('परसों')?.date).toBe('2026-11-27');
    expect(future('कल')?.date).toBe('2026-11-30');
    expect(future('परसों')?.date).toBe('2026-12-01');
  });

  it('romanised kal / parso', () => {
    expect(past('kal raat')?.date).toBe('2026-11-28');
    expect(future('parso')?.date).toBe('2026-12-01');
  });

  it('weekday: most recent past one / next one, never today', () => {
    expect(past('सोमवार')?.date).toBe('2026-11-23');
    expect(future('सोमवार')?.date).toBe('2026-11-30');
    expect(past('रविवार')?.date).toBe('2026-11-22');
    expect(future('रविवार')?.date).toBe('2026-12-06');
    expect(past('friday')?.date).toBe('2026-11-27');
  });

  it('"28 नवंबर", "28 november", "28/11"', () => {
    expect(past('28 नवंबर')?.date).toBe('2026-11-28');
    expect(past('28 november')?.date).toBe('2026-11-28');
    expect(past('28/11')?.date).toBe('2026-11-28');
    expect(past('15 दिसंबर')?.date).toBe('2025-12-15'); // a past date can't be next month
    expect(future('2 जनवरी')?.date).toBe('2027-01-02');
  });

  it('"5 तारीख" in future mode = next 5th; past mode = most recent 5th', () => {
    expect(future('5 तारीख')?.date).toBe('2026-12-05');
    expect(future('30 तारीख')?.date).toBe('2026-11-30');
    expect(past('5 तारीख')?.date).toBe('2026-11-05');
    expect(future('पाँच तारीख')?.date).toBe('2026-12-05');
  });

  it('returns null when neither day nor time is mentioned', () => {
    expect(past('एजेंट ने धमकी दी')).toBeNull();
    expect(past('')).toBeNull();
    expect(past('🙏🙏')).toBeNull();
  });
});

describe('parseDateTime: times', () => {
  it('"10 बजे" alone has unknown am/pm and keeps the raw hour', () => {
    expect(past('10 बजे')).toMatchObject({ hour: 10, ampmKnown: false });
    expect(past('दस बजे')).toMatchObject({ hour: 10, ampmKnown: false });
  });

  it('सुबह = am; दोपहर, शाम, रात = pm', () => {
    expect(past('सुबह 7 बजे')).toMatchObject({ hour: 7, ampmKnown: true });
    expect(past('दोपहर 2 बजे')).toMatchObject({ hour: 14, ampmKnown: true });
    expect(past('शाम 6 बजे')).toMatchObject({ hour: 18, ampmKnown: true });
    expect(past('रात 10 बजे')).toMatchObject({ hour: 22, ampmKnown: true });
    expect(past('रात 12 बजे')).toMatchObject({ hour: 0, ampmKnown: true });
    expect(past('दोपहर 12 बजे')).toMatchObject({ hour: 12, ampmKnown: true });
  });

  it('fractions: साढ़े, सवा, पौने', () => {
    expect(past('साढ़े 9 बजे')).toMatchObject({ hour: 9, minute: 30 });
    expect(past('सवा 8')).toMatchObject({ hour: 8, minute: 15 });
    expect(past('पौने 7 बजे')).toMatchObject({ hour: 6, minute: 45 });
  });

  it('clock forms: 10:30, 9.15, 9:15 pm, 21:15', () => {
    expect(past('10:30')).toMatchObject({ hour: 10, minute: 30, ampmKnown: false });
    expect(past('9.15 बजे')).toMatchObject({ hour: 9, minute: 15 });
    expect(past('9:15 pm')).toMatchObject({ hour: 21, minute: 15, ampmKnown: true });
    expect(past('9:15 p.m.')).toMatchObject({ hour: 21, minute: 15, ampmKnown: true });
    expect(past('21:15')).toMatchObject({ hour: 21, minute: 15, ampmKnown: true });
    expect(past('7 am')).toMatchObject({ hour: 7, ampmKnown: true });
  });

  it('"9 बजकर 15 मिनट"', () => {
    expect(past('रात 9 बजकर 15 मिनट')).toMatchObject({ hour: 21, minute: 15, ampmKnown: true });
  });

  it('the demo complaint: कल रात 10 बजे -> 2026-11-28 22:00', () => {
    expect(past('कल रात 10 बजे एजेंट ने फ़ोन किया')).toMatchObject({
      date: '2026-11-28',
      hour: 22,
      minute: 0,
      ampmKnown: true,
      text: 'कल रात 10 बजे',
    });
  });

  it('Hinglish: "मंगलवार शाम साढ़े सात बजे"', () => {
    expect(past('मंगलवार शाम साढ़े सात बजे')).toMatchObject({ date: '2026-11-24', hour: 19, minute: 30, ampmKnown: true });
    expect(future('मंगलवार शाम साढ़े सात बजे')?.date).toBe('2026-12-01');
  });

  it('Hinglish romanised: "parso raat 9 baje call aaya"', () => {
    expect(past('parso raat 9 baje call aaya')).toMatchObject({ date: '2026-11-27', hour: 21, ampmKnown: true });
  });

  it('Hinglish: "kal subah 7 baje" and "aaj shaam 8 baje"', () => {
    expect(past('kal subah 7 baje')).toMatchObject({ date: '2026-11-28', hour: 7, ampmKnown: true });
    expect(past('aaj shaam 8 baje')).toMatchObject({ date: '2026-11-29', hour: 20, ampmKnown: true });
  });

  it('the lender name सवेरा is not read as सुबह', () => {
    expect(past('सवेरा फाइनेंस के एजेंट ने परसों 10 बजे फ़ोन करके धमकी दी')).toMatchObject({
      date: '2026-11-27',
      hour: 10,
      ampmKnown: false,
    });
  });

  it('amounts and counts are not times', () => {
    expect(past('शाम को 500 रुपये')).toBeNull();
    expect(past('3 बार फ़ोन आया')).toBeNull();
  });
});

describe('period helpers', () => {
  it('parsePeriodAnswer', () => {
    expect(parsePeriodAnswer('सुबह')).toBe('morning');
    expect(parsePeriodAnswer('रात')).toBe('night');
    expect(parsePeriodAnswer('रात को')).toBe('night');
    expect(parsePeriodAnswer('शाम')).toBe('evening');
    expect(parsePeriodAnswer('दोपहर')).toBe('noon');
    expect(parsePeriodAnswer('raat')).toBe('night');
    expect(parsePeriodAnswer('morning')).toBe('morning');
    expect(parsePeriodAnswer('सुबह नहीं, रात')).toBe('night');
    expect(parsePeriodAnswer('pm')).toBe('pm');
    expect(parsePeriodAnswer('पता नहीं')).toBeNull();
  });

  it('applyPeriod converts the raw hour', () => {
    const dt = past('परसों 10 बजे')!;
    expect(applyPeriod(dt, 'pm')).toMatchObject({ hour: 22, ampmKnown: true, date: '2026-11-27' });
    expect(applyPeriod(dt, 'am')).toMatchObject({ hour: 10, ampmKnown: true });
    expect(applyPeriod({ hour: 12, ampmKnown: false, text: '12 बजे' }, 'am').hour).toBe(0);
  });

  it('applyPeriod with a part of day matches the same words said inline', () => {
    const dt = past('कल 2 बजे')!;
    expect(applyPeriod(dt, 'night').hour).toBe(past('कल रात 2 बजे')!.hour);
    expect(applyPeriod(dt, 'night')).toMatchObject({ hour: 2, ampmKnown: true });
    expect(formatDateTimeHi(applyPeriod(dt, 'night'))).toBe('28 नवंबर रात 2 बजे');
    expect(applyPeriod(past('परसों 10 बजे')!, 'night').hour).toBe(22);
    expect(applyPeriod(dt, 'noon').hour).toBe(14);
    expect(applyPeriod(dt, 'morning').hour).toBe(2);
    expect(applyPeriod({ hour: 7, ampmKnown: false, text: '7 बजे' }, 'evening').hour).toBe(19);
  });

  it('mergeDateTime: b fills in and overrides parts of a', () => {
    const a = past('कल रात')!;
    const b = past('10 बजे')!;
    expect(mergeDateTime(a, b)).toMatchObject({ date: '2026-11-28', hour: 22, ampmKnown: true });
    expect(mergeDateTime(undefined, b)).toMatchObject({ hour: 10 });
    expect(mergeDateTime(a, undefined)).toMatchObject({ date: '2026-11-28' });
    expect(mergeDateTime(past('कल 10 बजे')!, past('परसों')!)).toMatchObject({ date: '2026-11-27', hour: 10 });
  });
});

describe('formatting', () => {
  it('formatDateTimeHi', () => {
    expect(formatDateTimeHi({ date: '2026-11-28', hour: 22, minute: 0, ampmKnown: true, text: '' })).toBe('28 नवंबर रात 10 बजे');
    expect(formatDateTimeHi({ date: '2026-11-28', hour: 7, minute: 30, ampmKnown: true, text: '' })).toBe('28 नवंबर सुबह 7:30 बजे');
    expect(formatDateTimeHi({ hour: 14, minute: 0, ampmKnown: true, text: '' })).toBe('दोपहर 2 बजे');
    expect(formatDateTimeHi({ hour: 10, ampmKnown: false, text: '' })).toBe('10 बजे');
  });

  it('ymd and toLocalISO', () => {
    expect(ymd(now)).toBe('2026-11-29');
    expect(toLocalISO(new Date(2026, 10, 29, 21, 5))).toBe('2026-11-29T21:05');
  });
});
