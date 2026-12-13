// The four RBI recovery-conduct rules. The calling-hours window depends on the loan: microfinance loans follow
// the RBI microfinance directions (9 am to 6 pm); other loans follow the 12 Aug 2022 recovery-agent circular
// (8 am to 7 pm), which itself excludes microfinance loans.
import type { LoanType, RuleId, RuleInput, RuleResult } from './types';
import { formatDateTimeHi } from './parse/datetime';
import { findFamily, findThreat } from './parse/slots';

/** Allowed calling window in minutes from midnight, both ends allowed, per rulebook. */
export const CALL_HOURS: Record<LoanType, { from: number; to: number; hi: string; en: string }> = {
  microfinance: {
    from: 9 * 60,
    to: 18 * 60,
    hi: 'सुबह 9 बजे से पहले या शाम 6 बजे के बाद फ़ोन नहीं',
    en: 'No calls before 9:00 am or after 6:00 pm (microfinance loans)',
  },
  other: {
    from: 8 * 60,
    to: 19 * 60,
    hi: 'सुबह 8 बजे से पहले या शाम 7 बजे के बाद फ़ोन नहीं',
    en: 'No calls before 8:00 am or after 7:00 pm',
  },
};

export const RULE_TEXT: Record<RuleId, { hi: string; en: string }> = {
  1: { hi: CALL_HOURS.microfinance.hi, en: CALL_HOURS.microfinance.en },
  2: {
    hi: 'धमकी, गाली या बेइज़्ज़ती नहीं',
    en: 'No threats, abuse, intimidation or public humiliation',
  },
  3: {
    hi: 'घरवालों, रिश्तेदारों या पड़ोसियों को फ़ोन या बताना नहीं',
    en: 'No contacting or telling family members, relatives, friends or neighbours',
  },
  4: {
    hi: 'बार-बार फ़ोन करके परेशान करना नहीं',
    en: 'No harassment through repeated calls',
  },
};

const result = (
  id: RuleId,
  status: RuleResult['status'],
  evidence = '',
  text: { hi: string; en: string } = RULE_TEXT[id],
): RuleResult => ({ id, status, evidence, titleHi: text.hi, titleEn: text.en });

/** Always 4 results, ids 1..4. */
export function checkRules(input: RuleInput): RuleResult[] {
  const transcript = String(input?.transcript ?? '');
  const agentSaid = String(input?.agentSaid ?? '');

  // 1. Calling hours, by rulebook (both ends allowed).
  const hours = CALL_HOURS[input?.loanType ?? 'microfinance'];
  const dt = input?.datetime;
  let r1: RuleResult;
  if (!dt || typeof dt.hour !== 'number' || !dt.ampmKnown) {
    r1 = result(1, 'unsure', '', hours);
  } else {
    const mins = dt.hour * 60 + (dt.minute ?? 0);
    const late = mins < hours.from || mins > hours.to;
    r1 = result(1, late ? 'fail' : 'pass', dt.text || formatDateTimeHi(dt), hours);
  }

  // 2. Threats / abuse / humiliation.
  const judged = input?.threat;
  const threat = judged ? undefined : (findThreat(agentSaid) ?? findThreat(transcript));
  const r2 = judged
    ? judged.verdict === 'yes'
      ? result(2, 'fail', judged.quote ?? '')
      : result(2, judged.verdict === 'no' ? 'pass' : 'unsure')
    : threat
      ? result(2, 'fail', threat)
      : result(2, 'pass');

  // 3. Family / neighbours contacted or threatened to be told.
  let r3: RuleResult;
  if (input?.familyContacted === true) {
    const found = findFamily(`${input.familyEvidence ?? ''}\n${transcript}`);
    r3 = result(3, 'fail', input.familyEvidence || found?.evidence || '');
  } else if (input?.familyContacted === false) {
    r3 = result(3, 'pass');
  } else {
    const found = findFamily(transcript);
    r3 = found?.contacted ? result(3, 'fail', found.evidence) : result(3, 'pass');
  }

  // 4. Repeated calls: only judged when a count was mentioned.
  const n = input?.callCount;
  const r4 =
    typeof n !== 'number' || !Number.isFinite(n)
      ? result(4, 'unsure')
      : result(4, n >= 3 ? 'fail' : 'pass', `${n} बार फ़ोन`);

  return [r1, r2, r3, r4];
}

export function brokenRules(r: RuleResult[]): RuleResult[] {
  return (r ?? []).filter((x) => x?.status === 'fail');
}
