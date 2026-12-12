import { describe, expect, it } from 'vitest';
import { SAMPLE_CASES, regulatorStats } from './regulator';
import type { Complaint } from './types';

const own = (tier: 1 | 2 | 3, hour: number, ruleIds: number[]): Complaint =>
  ({
    ref: `GW-20261212-00${tier}`,
    createdAt: '2026-12-12T10:00:00.000Z',
    slots: { lender: 'सवेरा फाइनेंस', datetime: { hour, ampmKnown: true, text: '' } },
    rules: ruleIds.map((id) => ({ id, status: 'fail', evidence: '', titleHi: '', titleEn: '' })),
    status: tier === 3 ? 'रोकी गई (जाँच बाकी)' : 'भेजी गई (डेमो)',
    letterHi: '',
    letterEn: '',
    source: 'spoken',
    verification: { checks: [], grade: 'B', tier, routeHi: [], routeEn: [] },
  }) as Complaint;

describe('regulator view', () => {
  it('counts only verified complaints, by tier and rule', () => {
    const s = regulatorStats([own(1, 22, [1, 2]), own(3, 11, [2])], [], false);
    expect(s.total).toBe(2);
    expect(s.byTier).toEqual({ 1: 1, 2: 0, 3: 1 });
    expect(s.byRule[2]).toBe(2);
  });

  it('held (tier 3) complaints are not counted against the lender', () => {
    const s = regulatorStats([own(3, 22, [2])], [], false);
    expect(s.lenders).toEqual([]);
  });

  it('raises pattern alerts across borrowers for repeated threats and night calls', () => {
    const s = regulatorStats([], [], true);
    expect(s.total).toBe(SAMPLE_CASES.length);
    expect(s.alerts.some((a) => a.lender === 'सवेरा फाइनेंस' && a.text.includes('threat'))).toBe(true);
    expect(s.alerts.some((a) => a.text.includes('9 am to 6 pm'))).toBe(true);
    expect(s.nightShare).toBeGreaterThan(0);
  });

  it('a saved record with no rule broken is not sent to the regulator', () => {
    const saved = { ...own(1, 11, []), verification: undefined } as Complaint;
    expect(regulatorStats([saved], [], false).total).toBe(0);
  });
});

describe('not sent', () => {
  it('lists saved-only complaints and routed records with the reason, so nothing vanishes', async () => {
    const { unsentItems } = await import('./regulator');
    const saved = { ...own(1, 11, []), ref: 'GW-20261212-009', verification: undefined } as Complaint;
    const rec = { ref: 'GR-20261212-001', createdAt: '2026-12-12T11:00:00.000Z', moduleId: 'pds-ration', text: 'कोटेदार ने अनाज कम दिया', routeHi: '', status: 'सहेजी गई' as const };
    const u = unsentItems([saved, own(1, 22, [1])], [rec]);
    expect(u.map((x) => x.ref)).toEqual(['GR-20261212-001', 'GW-20261212-009']);
    expect(u[0].reason).toContain('reserve');
    expect(u[1].reason).toContain('No RBI rule broken');
  });
});
