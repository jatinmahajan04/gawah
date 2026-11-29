// The four RBI recovery-agent rules (RBI circular of 12 Aug 2022 on recovery agents).
import type { RuleId, RuleInput, RuleResult } from './types';
import { formatDateTimeHi } from './parse/datetime';
import { findFamily, findThreat } from './parse/slots';

export const RULE_TEXT: Record<RuleId, { hi: string; en: string }> = {
  1: {
    hi: 'सुबह 8 बजे से पहले या शाम 7 बजे के बाद फ़ोन नहीं',
    en: 'No calls before 8:00 am or after 7:00 pm',
  },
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

const result = (id: RuleId, status: RuleResult['status'], evidence = ''): RuleResult => ({
  id,
  status,
  evidence,
  titleHi: RULE_TEXT[id].hi,
  titleEn: RULE_TEXT[id].en,
});

/** Always 4 results, ids 1..4. */
export function checkRules(input: RuleInput): RuleResult[] {
  const transcript = String(input?.transcript ?? '');
  const agentSaid = String(input?.agentSaid ?? '');

  // 1. Calling hours 08:00 to 19:00 (both ends allowed).
  const dt = input?.datetime;
  let r1: RuleResult;
  if (!dt || typeof dt.hour !== 'number' || !dt.ampmKnown) {
    r1 = result(1, 'unsure');
  } else {
    const mins = dt.hour * 60 + (dt.minute ?? 0);
    r1 = result(1, mins < 8 * 60 || mins > 19 * 60 ? 'fail' : 'pass', dt.text || formatDateTimeHi(dt));
  }

  // 2. Threats / abuse / humiliation.
  const threat = findThreat(agentSaid) ?? findThreat(transcript);
  const r2 = threat ? result(2, 'fail', threat) : result(2, 'pass');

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
