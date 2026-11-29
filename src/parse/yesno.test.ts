import { describe, expect, it } from 'vitest';
import { parseYesNo } from './yesno';

describe('parseYesNo', () => {
  it.each(['हाँ', 'हां', 'haan', 'जी', 'हाँ जी', 'ठीक है', 'सही है', 'yes', 'ok', 'OK.', 'हाँ।', 'Haan!', 'जी हाँ'])(
    'yes: %s',
    (t) => {
      expect(parseYesNo(t)).toBe('yes');
    },
  );

  it.each(['नहीं', 'ना', 'nahi', 'गलत', 'no', 'नही', 'जी नहीं', 'सही नहीं है', 'ठीक नहीं'])('no: %s', (t) => {
    expect(parseYesNo(t)).toBe('no');
  });

  it.each(['पता नहीं', 'बाद में', 'शायद', 'मुझे नहीं पता', 'pata nahi', 'baad mein'])('uncertain -> null: %s', (t) => {
    expect(parseYesNo(t)).toBeNull();
  });

  it('Hinglish: "ठीक है भेज दो" -> yes', () => {
    expect(parseYesNo('ठीक है भेज दो')).toBe('yes');
  });

  it('Hinglish: "नहीं गलत है" -> no', () => {
    expect(parseYesNo('नहीं गलत है')).toBe('no');
  });

  it('Hinglish: "haan bhej do" -> yes, "nahi galat hai" -> no', () => {
    expect(parseYesNo('haan bhej do')).toBe('yes');
    expect(parseYesNo('nahi galat hai')).toBe('no');
  });

  it('nukta variant: "ग़लत" -> no', () => {
    expect(parseYesNo('ग़लत')).toBe('no');
  });

  it('a yes word leading a longer answer', () => {
    expect(parseYesNo('हाँ, उसने यही कहा था')).toBe('yes');
  });

  it('checks every alternative', () => {
    expect(parseYesNo(['हाँ', 'ना'])).toBeNull();
    expect(parseYesNo(['हां जी', 'हाँ'])).toBe('yes');
    expect(parseYesNo(['नहीं', 'नही'])).toBe('no');
    expect(parseYesNo(['हाँ', 'पता नहीं'])).toBeNull();
    expect(parseYesNo(['हाँ', 'हम्म'])).toBe('yes');
    expect(
      parseYesNo([
        { transcript: 'हाँ', confidence: 0.9 },
        { transcript: 'हां', confidence: 0.5 },
      ]),
    ).toBe('yes');
  });

  it('never yes without a clear yes word; never throws', () => {
    expect(parseYesNo('मेरा नाम सीता है')).toBeNull();
    expect(parseYesNo('')).toBeNull();
    expect(parseYesNo([])).toBeNull();
    expect(parseYesNo('😀👍')).toBeNull();
    expect(parseYesNo('हाँ नहीं')).toBeNull();
    expect(parseYesNo(null as unknown as string)).toBeNull();
    expect(parseYesNo('बहुत '.repeat(10000))).toBeNull();
  });
});
