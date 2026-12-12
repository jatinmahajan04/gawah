import { describe, expect, it } from 'vitest';
import { verify, evidenceGrade, filedLine } from './verify';
import { checkRules } from './rules';
import { extractSlots } from './parse/slots';
import type { Complaint, Slots } from './types';

const now = new Date(2026, 10, 29, 12, 0);
const EXAMPLE = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';
const slotsOf = (t: string, lender = 'सवेरा फाइनेंस'): Slots => ({ ...extractSlots(t, { now }), lender });
const base = (slots: Slots, extra: Partial<Parameters<typeof verify>[0]> = {}) =>
  verify({ slots, rules: checkRules({ ...slots, transcript: EXAMPLE }), source: 'spoken', consent: true, confirmed: true, others: [], ...extra });
const status = (v: ReturnType<typeof verify>, id: string) => v.checks.find((c) => c.id === id)?.status;

describe('verification', () => {
  it('a confirmed spoken complaint with exact day and time, known lender and consent is tier 1, grade B', () => {
    const v = base(slotsOf(EXAMPLE));
    expect(v.grade).toBe('B');
    expect(v.tier).toBe(1);
    expect(v.routeEn[0]).toContain('RBI Ombudsman');
    expect(v.checks.map((c) => c.id)).toEqual(['identity', 'loan', 'call', 'evidence', 'consistency', 'corroboration']);
  });

  it('a recorded call is grade A, and the call check passes', () => {
    const v = base(slotsOf(EXAMPLE), { source: 'call' });
    expect(v.grade).toBe('A');
    expect(status(v, 'call')).toBe('pass');
  });

  it('no consent: identity and loan fail, the complaint is held (tier 3) and sent nowhere', () => {
    const v = base(slotsOf(EXAMPLE), { consent: false });
    expect(v.tier).toBe(3);
    expect(v.routeEn).toEqual([]);
    expect(filedLine(v)).toContain('रोकी गई');
  });

  it('an unknown lender leaves the bureau check pending: tier 2', () => {
    const v = base(slotsOf(EXAMPLE, 'उजाला फाइनेंस'));
    expect(status(v, 'loan')).toBe('pending');
    expect(v.tier).toBe(2);
    expect(filedLine(v)).toContain('रिकॉर्डिंग');
  });

  it('a vague day ("पिछले हफ्ते") is grade C, so tier 2', () => {
    const s = slotsOf('पिछले हफ्ते रात 10 बजे एजेंट ने धमकी दी');
    expect(evidenceGrade({ source: 'spoken', slots: s, rules: checkRules({ ...s, transcript: 'धमकी दी' }) })).toBe('C');
    expect(base(s).tier).toBe(2);
  });

  it('other complaints about the same lender corroborate', () => {
    const other = { slots: { lender: 'सवेरा फाइनेंस' }, status: 'भेजी गई (डेमो)' } as Complaint;
    expect(status(base(slotsOf(EXAMPLE), { others: [other, other] }), 'corroboration')).toBe('pass');
  });

  it('every spoken line after filing says the lender was told nothing, unless held', () => {
    expect(filedLine(base(slotsOf(EXAMPLE)))).toContain('लेंडर को आपके बारे में कुछ नहीं बताया गया');
  });
});
