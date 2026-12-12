// What the regulator (RBI Ombudsman / SRO) sees: verified complaints, held ones, and patterns across lenders.
// Pure functions over saved complaints, plus clearly labelled sample cases from other (made-up) borrowers.
import type { Complaint, RoutedRecord, RuleId, Tier } from './types';
import { brokenRules } from './rules';
import { pressureOf, type Pressure } from './amend';

export type Case = {
  ref: string;
  createdAt: string;
  lender: string;
  tier: Tier | null;
  grade: string;
  rules: RuleId[];
  night: boolean;
  source: 'spoken' | 'call';
  sealed: boolean;
  sample: boolean;
  complaint?: Complaint;
  /** Changed after filing: alert = weakened (possible pressure), note = changed soon after filing. */
  pressure?: Pressure | null;
  /** The optional LLM helped read some of her words (she confirmed them at the read-back). */
  assisted?: boolean;
};

export type LenderRow = { lender: string; cases: number; threats: number; family: number; night: number; gradeA: number };
export type Alert = { lender: string; text: string; ref?: string; kind?: 'pressure' | 'pattern' };

/** Saved on her phone but not sent to the regulator, with the reason, so nothing seems to vanish. */
export type Unsent = { ref: string; createdAt: string; what: string; reason: string };

export type Stats = {
  total: number;
  byTier: Record<1 | 2 | 3, number>;
  byRule: Record<RuleId, number>;
  nightShare: number;
  lenders: LenderRow[];
  alerts: Alert[];
  otherModules: number;
  cases: Case[];
};

const isNight = (h?: number) => h !== undefined && (h < 9 || h > 18);

export function caseOf(c: Complaint, sample = false): Case {
  const v = c.verification;
  return {
    ref: c.ref,
    createdAt: c.createdAt,
    lender: c.slots?.lender || 'Not stated',
    tier: v?.tier ?? null,
    grade: v?.grade ?? '-',
    rules: brokenRules(c.rules ?? []).map((r) => r.id),
    night: isNight(c.slots?.datetime?.hour),
    source: c.source,
    sealed: Boolean(c.seal),
    sample,
    complaint: c,
    pressure: pressureOf(c),
    assisted: Boolean(c.chain?.some((x) => x.kind === 'assist')),
  };
}

// Sample cases from other borrowers. Lender names are placeholders, not real companies.
const S = (ref: string, day: number, lender: string, tier: Tier, grade: string, rules: RuleId[], night: boolean, source: 'spoken' | 'call'): Case => ({
  ref,
  createdAt: new Date(2026, 11, day, 10, 0).toISOString(),
  lender,
  tier,
  grade,
  rules,
  night,
  source,
  sealed: true,
  sample: true,
});
export const SAMPLE_CASES: Case[] = [
  S('GW-20261201-004', 1, 'सवेरा फाइनेंस', 1, 'A', [1, 2], true, 'call'),
  S('GW-20261202-002', 2, 'सवेरा फाइनेंस', 2, 'C', [2], false, 'spoken'),
  S('GW-20261203-007', 3, 'डेमो लेंडर B', 1, 'B', [1, 3], true, 'spoken'),
  S('GW-20261204-001', 4, 'सवेरा फाइनेंस', 1, 'A', [2, 3], true, 'call'),
  S('GW-20261205-003', 5, 'डेमो लेंडर C', 2, 'B', [4], false, 'spoken'),
  S('GW-20261206-005', 6, 'डेमो लेंडर B', 3, 'C', [2], false, 'spoken'),
  S('GW-20261207-002', 7, 'सवेरा फाइनेंस', 1, 'B', [1, 2], true, 'spoken'),
  S('GW-20261208-006', 8, 'डेमो लेंडर B', 2, 'C', [1], true, 'spoken'),
  S('GW-20261209-001', 9, 'डेमो लेंडर C', 1, 'A', [3], false, 'call'),
  S('GW-20261210-004', 10, 'सवेरा फाइनेंस', 2, 'B', [1], true, 'spoken'),
];

/** Aggregate for the regulator. Saved-only records (no rule broken) are not complaints to the regulator. */
export function regulatorStats(complaints: Complaint[], records: RoutedRecord[] = [], withSample = true): Stats {
  const own = complaints.filter((c) => c.verification).map((c) => caseOf(c));
  const cases = [...own, ...(withSample ? SAMPLE_CASES : [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byTier = { 1: 0, 2: 0, 3: 0 } as Record<1 | 2 | 3, number>;
  const byRule = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<RuleId, number>;
  const rows = new Map<string, LenderRow>();
  for (const k of cases) {
    if (k.tier) byTier[k.tier]++;
    for (const r of k.rules) byRule[r]++;
    if (k.tier === 3) continue; // held: not sent, not counted against the lender
    const row = rows.get(k.lender) ?? { lender: k.lender, cases: 0, threats: 0, family: 0, night: 0, gradeA: 0 };
    row.cases++;
    if (k.rules.includes(2)) row.threats++;
    if (k.rules.includes(3)) row.family++;
    if (k.night) row.night++;
    if (k.grade === 'A') row.gradeA++;
    rows.set(k.lender, row);
  }
  const lenders = [...rows.values()].sort((a, b) => b.cases - a.cases);
  const alerts: Alert[] = [];
  // Possible pressure on one borrower comes first: someone may need a call today.
  for (const k of cases) {
    if (k.pressure?.level === 'alert') alerts.push({ lender: k.lender, ref: k.ref, kind: 'pressure', text: k.pressure.text });
  }
  for (const r of lenders) {
    if (r.threats >= 3) alerts.push({ lender: r.lender, kind: 'pattern', text: `${r.threats} verified threat complaints: audit this lender's recovery calls` });
    if (r.night >= 3) alerts.push({ lender: r.lender, kind: 'pattern', text: `${r.night} calls outside 9 am to 6 pm: request call recordings for those dates` });
  }
  const sent = cases.filter((k) => k.tier !== 3);
  return {
    total: cases.length,
    byTier,
    byRule,
    nightShare: sent.length ? sent.filter((k) => k.night).length / sent.length : 0,
    lenders,
    alerts,
    otherModules: records.length,
    cases,
  };
}

const MODULE_NAME: Record<string, string> = { 'pds-ration': 'Ration shop', general: 'Other public grievance' };

export function unsentItems(complaints: Complaint[], records: RoutedRecord[] = []): Unsent[] {
  const out: Unsent[] = [];
  for (const c of complaints) {
    if (c.verification) continue;
    const noRule = brokenRules(c.rules ?? []).length === 0;
    out.push({
      ref: c.ref,
      createdAt: c.createdAt,
      what: `Loan recovery: ${c.slots?.lender || 'lender not stated'}`,
      reason: noRule ? 'No RBI rule broken: saved as a record on her phone only' : 'Filed before verification was added: not sent',
    });
  }
  for (const r of records) {
    out.push({
      ref: r.ref,
      createdAt: r.createdAt,
      what: `${MODULE_NAME[r.moduleId] ?? r.moduleId}: "${r.text}"`,
      reason: r.moduleId === 'general' ? 'Not an RBI matter: would go to CPGRAMS or the state portal' : 'Module in reserve: saved, not yet filed',
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
