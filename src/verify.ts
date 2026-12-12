// Gawah's own verification, so a complaint can go straight to the regulator without asking the lender.
// Identity and the credit-bureau check are simulated in the prototype and say so ("डेमो").
import type { CallLine, Check, Complaint, EvidenceGrade, Slots, Tier, Verification } from './types';
import { brokenRules } from './rules';
import type { RuleResult } from './types';
import { moduleById } from './modules/registry';

// Demo credit-bureau records: lenders with an active loan for this borrower. Made-up lender only.
const DEMO_BUREAU = new Set(['सवेरा फाइनेंस']);

export type VerifyInput = {
  slots: Slots;
  rules: RuleResult[];
  source: 'spoken' | 'call';
  /** She agreed to the identity and loan check. */
  consent: boolean;
  /** She heard the full read-back and said a clear yes. */
  confirmed: boolean;
  evidence?: CallLine[];
  /** Complaints already saved, for corroboration. */
  others: Complaint[];
};

const check = (id: Check['id'], status: Check['status'], hi: string, en: string): Check => ({ id, status, hi, en });

export function evidenceGrade(input: Pick<VerifyInput, 'source' | 'slots' | 'rules'>): EvidenceGrade {
  if (input.source === 'call') return 'A';
  const dt = input.slots.datetime;
  const exact = dt?.date !== undefined && dt.hour !== undefined && dt.ampmKnown && !dt.approx;
  const quoted = brokenRules(input.rules).some((r) => r.evidence);
  return exact && quoted ? 'B' : 'C';
}

export function verify(input: VerifyInput): Verification {
  const { slots, consent } = input;
  const lender = slots.lender ?? '';
  const grade = evidenceGrade(input);
  const checks: Check[] = [];

  checks.push(
    consent
      ? check('identity', 'pass', 'इसी फ़ोन के नंबर से पहचान (डेमो)', 'Identity from the number of the phone used (demo)')
      : check('identity', 'fail', 'जाँच की अनुमति नहीं मिली', 'No consent to verify'),
  );

  if (!consent) checks.push(check('loan', 'fail', 'जाँच की अनुमति नहीं मिली', 'No consent to verify'));
  else if (DEMO_BUREAU.has(lender))
    checks.push(check('loan', 'pass', `क्रेडिट ब्यूरो में ${lender} के चालू लोन की जाँच (डेमो)`, `Credit-bureau check of an active loan with ${lender} (demo)`));
  else
    checks.push(check('loan', 'pending', 'क्रेडिट ब्यूरो से लोन की जाँच बाकी', 'Credit-bureau loan check pending'));

  const dt = slots.datetime;
  if (input.source === 'call')
    checks.push(check('call', 'pass', 'कॉल गवाह ने खुद रिकॉर्ड की: समय और नंबर दर्ज', 'Call recorded by Gawah: time and number logged'));
  else if (dt?.date !== undefined && dt.hour !== undefined)
    checks.push(check('call', 'pending', 'फ़ोन के कॉल-लॉग से मिलान बाकी', 'Match with the phone call log pending'));
  else checks.push(check('call', 'fail', 'कॉल का दिन या समय पता नहीं', 'Day or time of the call not known'));

  const gradeHi = { A: 'रिकॉर्ड की गई कॉल', B: 'तारीख और समय के साथ उनका बयान', C: 'सिर्फ़ उनका बयान' }[grade];
  const gradeEn = { A: 'call recorded by Gawah', B: 'her statement with exact day and time', C: 'her statement only' }[grade];
  checks.push(check('evidence', grade === 'C' ? 'pending' : 'pass', `सबूत ग्रेड ${grade}: ${gradeHi}`, `Evidence grade ${grade}: ${gradeEn}`));

  checks.push(
    input.confirmed
      ? check('consistency', 'pass', 'पूरी शिकायत सुनकर साफ़ "हाँ" कहा', 'Heard the full complaint read back and said a clear yes')
      : check('consistency', 'fail', 'पुष्टि नहीं हुई', 'Not confirmed'),
  );

  const same = lender ? input.others.filter((c) => c.slots?.lender === lender && c.status === 'भेजी गई (डेमो)').length : 0;
  checks.push(
    same > 0
      ? check('corroboration', 'pass', `${lender} के बारे में ${same} और शिकायतें`, `${same} other complaint(s) about ${lender}`)
      : check('corroboration', 'pending', 'RBI की अपनी जाँच में एजेंट की उस समय की कॉल-रिकॉर्डिंग से मिलान होगा', "To be matched in the regulator's audit of the agent's recorded calls at that time"),
  );

  const ok = (id: Check['id']) => checks.find((c) => c.id === id)?.status;
  let tier: Tier = 3;
  if (ok('identity') === 'pass' && ok('consistency') === 'pass' && ok('loan') !== 'fail') {
    tier = ok('loan') === 'pass' && grade !== 'C' ? 1 : 2;
  }

  const route = moduleById('loan-recovery').route;
  return {
    checks,
    grade,
    tier,
    routeHi: tier === 3 ? [] : route.map((d) => d.hi),
    routeEn: tier === 3 ? [] : route.map((d) => d.en),
  };
}

/** What Gawah says after filing, by tier. */
export function filedLine(v: Verification): string {
  if (v.tier === 1)
    return 'शिकायत सीधे RBI लोकपाल को भेज दी गई, तेज़ प्रक्रिया में। लेंडर को आपके बारे में कुछ नहीं बताया गया। सवाल हो तो RBI हेल्पलाइन 14448 पर बात करें।';
  if (v.tier === 2)
    return 'शिकायत सीधे RBI लोकपाल को भेज दी गई। RBI अपनी जाँच करेगा, आपका नाम बताए बिना। लेंडर को आपके बारे में कुछ नहीं बताया गया।';
  return 'जाँच पूरी नहीं हुई, इसलिए शिकायत अभी रोकी गई है और सहेज ली गई है। अगली कॉल गवाह से रिकॉर्ड करवाएँ, तो सबूत पक्का होगा।';
}

export const TIER_HI: Record<Tier, string> = { 1: 'स्तर 1: जाँची गई, सबूत के साथ', 2: 'स्तर 2: जाँची गई, उनका बयान', 3: 'स्तर 3: जाँच बाकी, रोकी गई' };
export const TIER_EN: Record<Tier, string> = {
  1: 'Tier 1: verified with evidence (fast lane)',
  2: 'Tier 2: verified, her word (regulator to audit the call records)',
  3: 'Tier 3: verification incomplete, held (not sent)',
};
