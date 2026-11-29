import { describe, expect, it } from 'vitest';
import { extractNumbers, normalizeHi, numberToHindiWord, parseNumber } from './numbers';

describe('parseNumber', () => {
  it.each([
    ['दो हज़ार', 2000],
    ['दो हजार', 2000],
    ['डेढ़ हज़ार', 1500],
    ['ढाई सौ', 250],
    ['साढ़े तीन सौ', 350],
    ['सवा सौ', 125],
    ['पौने दो सौ', 175],
    ['सवा लाख', 125000],
    ['two thousand', 2000],
    ['fifteen hundred', 1500],
    ['twenty five', 25],
    ['five', 5],
    ['2,000', 2000],
    ['1,50,000', 150000],
    ['२०००', 2000],
    ['२,०००', 2000],
    ['दो हज़ार पाँच सौ', 2500],
    ['दो हज़ार पांच सौ', 2500],
    ['एक लाख बीस हज़ार', 120000],
    ['निन्यानवे', 99],
    ['पंद्रह', 15],
    ['पन्द्रह', 15],
    ['do hazaar', 2000],
    ['5 हज़ार', 5000],
  ])('%s = %d', (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it('Hinglish: "EMI पंद्रह सौ है" -> 1500', () => {
    expect(parseNumber('EMI पंद्रह सौ है')).toBe(1500);
  });

  it('Hinglish: "मेरी EMI 2,500 rupaye hai" -> 2500', () => {
    expect(parseNumber('मेरी EMI 2,500 rupaye hai')).toBe(2500);
  });

  it('returns null when there is no number, and never throws', () => {
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('नमस्ते 🙏😀')).toBeNull();
    expect(parseNumber(undefined as unknown as string)).toBeNull();
    expect(parseNumber('बहुत '.repeat(20000) + 'दो हज़ार')).toBe(2000);
  });
});

describe('extractNumbers', () => {
  it('finds all numbers in order with text and index', () => {
    const text = '5 तारीख तक 2,000 रुपये';
    expect(extractNumbers(text)).toEqual([
      { value: 5, text: '5', index: 0 },
      { value: 2000, text: '2,000', index: text.indexOf('2,000') },
    ]);
  });

  it('does not merge numbers across punctuation', () => {
    expect(extractNumbers('डेढ़ हज़ार, ढाई सौ').map((n) => n.value)).toEqual([1500, 250]);
  });

  it('keeps a number with no multiplier separate from the next one', () => {
    expect(extractNumbers('सुबह 7 बजे से तीन बार').map((n) => n.value)).toEqual([7, 3]);
  });
});

describe('numberToHindiWord', () => {
  it('gives Hindi words for small numbers', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(numberToHindiWord)).toEqual([
      'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस',
    ]);
    expect(numberToHindiWord(150)).toBe('150');
  });
});

describe('normalizeHi', () => {
  it('folds chandrabindu, nukta and Devanagari digits', () => {
    expect(normalizeHi('हाँ')).toBe(normalizeHi('हां'));
    expect(normalizeHi('हज़ार')).toBe('हजार');
    expect(normalizeHi('फ़ोन')).toBe('फोन');
    expect(normalizeHi('२०२६')).toBe('2026');
    expect(normalizeHi('OK')).toBe('ok');
  });
});
