// Recorded-call flow: three simulated calls from the (made-up) lender सवेरा फाइनेंस. React-free.
import type { CallLine, CallRecord, Complaint, ParsedDateTime, RuleResult, Slots } from '../types';
import { extractPromise, formatPromiseHi } from '../parse/slots';
import { formatDateTimeHi, ymd } from '../parse/datetime';
import { numberToHindiWord } from '../parse/numbers';
import { brokenRules, checkRules } from '../rules';
import { buildComplaint } from '../complaint';
import { getConsent, loadStore, nextSeq, saveCall, saveComplaint, savePromise, setConsent, updateCall } from '../store';
import type { CallView, Effects, FlowDef, StateDef } from './types';
import { bestOf, retry, unclearYesNo } from './runner';
import { CONSENT_QUESTION } from './complaint';
import { filedLine, verify } from '../verify';
import { buildChain, ruleTags, sealOf } from '../evidence';

export const DEMO_LENDER = 'सवेरा फाइनेंस';
export const DISCLOSURE = 'यह कॉल ग्राहक की ओर से गवाह द्वारा रिकॉर्ड की जा रही है।';
export const PROMISE_AGAIN = 'क्या वादा किया था? फिर से बताइए।';
export const CLEAN_CALL = 'इस कॉल में RBI का कोई नियम नहीं टूटा। कॉल सहेज ली गई।';
export const DECLINED_CALL = 'ठीक है, शिकायत नहीं भेजी। कॉल सहेज ली गई।';

export type Scenario = 'A' | 'B' | 'C';

export const CALLS: Record<Scenario, { hour: number; minute: number; label: string; text: string }> = {
  A: { hour: 11, minute: 0, label: 'सुबह 11:00', text: 'आपकी EMI 2,000 रुपये बाकी है। कब तक जमा करेंगी?' },
  B: { hour: 21, minute: 15, label: 'रात 9:15', text: 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।' },
  C: { hour: 14, minute: 0, label: 'दोपहर 2:00', text: 'आपके भाई को बता देंगे कि आपने लोन नहीं चुकाया।' },
};

export const SCENARIOS: Scenario[] = ['A', 'B', 'C'];

/** The call's time as a complaint datetime (today, period known). */
export function callDateTime(now: Date, sc: Scenario): ParsedDateTime {
  const c = CALLS[sc];
  const dt: ParsedDateTime = { date: ymd(now), hour: c.hour, minute: c.minute, ampmKnown: true, text: '' };
  dt.text = formatDateTimeHi(dt);
  return dt;
}

/** Rules for a call: the lender's words only, so her own reply never triggers a rule. */
export function callRules(lenderText: string, dt: ParsedDateTime): RuleResult[] {
  return checkRules({ transcript: lenderText, datetime: dt });
}

const RULE_SHORT: Record<number, (dt: ParsedDateTime) => string> = {
  1: (dt) => ((dt.hour ?? 12) < 12 ? 'सुबह 9 बजे से पहले फ़ोन' : 'शाम 6 बजे के बाद फ़ोन'),
  2: () => 'धमकी और बेइज़्ज़ती की बात',
  3: () => 'घरवालों को बताने की धमकी',
  4: () => 'बार-बार फ़ोन',
};

const joinHi = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} और ${xs[xs.length - 1]}`);

/**
 * "रात 9:15 बजे की इस कॉल में RBI के दो नियम टूटे: …". The call's own time is said aloud, so she hears that
 * the hours rule was checked against when the call actually came (no question needed).
 */
export function callSummaryHi(rules: RuleResult[], dt: ParsedDateTime): string {
  const broken = brokenRules(rules);
  const what = joinHi(broken.map((r) => RULE_SHORT[r.id](dt)));
  const n = broken.length;
  const when = dt.hour !== undefined ? `${formatDateTimeHi({ ...dt, date: undefined })} की ` : '';
  return n === 1 ? `${when}इस कॉल में RBI का एक नियम टूटा: ${what}।` : `${when}इस कॉल में RBI के ${numberToHindiWord(n)} नियम टूटे: ${what}।`;
}

export type CallOpts = { scenario: Scenario };

export type CallData = {
  scenario: Scenario;
  id: string;
  dt: ParsedDateTime;
  base: Date;
  lines: CallLine[];
  reply: string;
  promise: { amount?: number; date?: string; text: string } | null;
  promiseId?: string;
  rules: RuleResult[];
  complaint?: Complaint;
  ended: boolean;
};

function view(d: CallData): CallView {
  const c = CALLS[d.scenario];
  return {
    scenario: d.scenario,
    lender: DEMO_LENDER,
    timeLabel: c.label,
    lines: [...d.lines],
    rules: d.rules.length ? d.rules : null,
    ended: d.ended,
    complaintRef: d.complaint?.ref,
  };
}

function addLine(d: CallData, fx: Effects, speaker: CallLine['speaker'], text: string, offsetSec: number): void {
  d.lines.push({ speaker, text, at: new Date(d.base.getTime() + offsetSec * 1000).toISOString() });
  fx.setCall(view(d));
}

export const sayOnly = <D>(say: (d: D) => string | null, onInput: StateDef<D>['onInput'], voice?: 'gawah' | 'lender'): StateDef<D> => ({
  say,
  voice,
  expect: 'none',
  onInput,
  onUnclear: retry,
  onSilence: 'repeat',
  onNo: null,
});

export const callFlow: FlowDef<CallData, CallOpts> = {
  name: 'call',
  initial: 'disclosure',
  init: (opts, fx) => {
    const now = fx.now();
    const sc = opts.scenario;
    const c = CALLS[sc];
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), c.hour, c.minute, 0);
    const d: CallData = {
      scenario: sc,
      id: `${sc}-${now.getTime()}`,
      dt: callDateTime(now, sc),
      base,
      lines: [],
      reply: '',
      promise: null,
      rules: [],
      ended: false,
    };
    fx.setCall(view(d));
    return d;
  },
  states: {
    disclosure: sayOnly(
      () => DISCLOSURE,
      (d, _i, fx) => {
        addLine(d, fx, 'gawah', DISCLOSURE, 0);
        return { to: 'lenderLine' };
      },
    ),

    lenderLine: sayOnly(
      (d) => CALLS[d.scenario].text,
      (d, _i, fx) => {
        addLine(d, fx, 'lender', CALLS[d.scenario].text, 6);
        return { to: 'reply' };
      },
      'lender',
    ),

    // One listen for her reply; silence (or no mic) just means she did not reply.
    reply: {
      say: () => null,
      expect: 'free',
      onInput: (d, input, fx) => {
        d.reply = input.text;
        addLine(d, fx, 'borrower', input.text, 14);
        const n = fx.now();
        const p = bestOf(input.alts, (t) => extractPromise(t, { now: n }) ?? {});
        d.promise = 'text' in p ? (p as CallData['promise']) : null;
        return { to: 'hangUp' };
      },
      onUnclear: () => ({ to: 'hangUp' }),
      onSilence: () => ({ to: 'hangUp' }),
      onNo: null,
    },

    hangUp: sayOnly(
      () => null,
      (d, _i, fx) => {
        d.ended = true;
        fx.setCall(view(d));
        return d.promise ? { to: 'promiseConfirm' } : { to: 'rules' };
      },
    ),

    promiseConfirm: {
      say: (d) => `${formatPromiseHi(d.promise ?? { text: '' })} सही है?`,
      expect: 'yesno',
      onInput: (d, _i, fx) => {
        const n = fx.now();
        const p = d.promise!;
        d.promiseId = `P-${n.getTime()}`;
        savePromise({ id: d.promiseId, ...p, callId: d.id, confirmed: true, createdAt: n.toISOString() });
        return { to: 'rules' };
      },
      onNo: () => ({ to: 'promiseRetell' }),
      onUnclear: unclearYesNo('promiseConfirm'),
      onSilence: 'repeat',
    },

    promiseRetell: {
      say: () => PROMISE_AGAIN,
      expect: 'free',
      onInput: (d, input, fx) => {
        const n = fx.now();
        const p = bestOf(input.alts, (t) => extractPromise(t, { now: n }) ?? {});
        d.promise = 'text' in p ? (p as CallData['promise']) : { text: input.text };
        return { to: 'promiseConfirm' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    rules: sayOnly(
      () => null,
      (d, _i, fx) => {
        const lenderText = d.lines.filter((l) => l.speaker === 'lender').map((l) => l.text).join('\n');
        d.rules = callRules(lenderText, d.dt);
        const rec: CallRecord = {
          id: d.id,
          scenario: d.scenario,
          lender: DEMO_LENDER,
          startedAt: `${d.dt.date}T${String(d.dt.hour).padStart(2, '0')}:${String(d.dt.minute ?? 0).padStart(2, '0')}`,
          transcript: [...d.lines],
          rules: d.rules,
        };
        if (d.promiseId) rec.promiseId = d.promiseId;
        saveCall(rec);
        fx.setCall(view(d));
        return brokenRules(d.rules).length ? { to: 'offer' } : { to: 'clean' };
      },
    ),

    offer: {
      say: (d) => `${callSummaryHi(d.rules, d.dt)} शिकायत भेज दूँ?`,
      expect: 'yesno',
      onInput: () => (getConsent() === undefined ? { to: 'consent' } : { to: 'file' }),
      onNo: () => ({ to: 'declined' }),
      onUnclear: unclearYesNo('offer'),
      onSilence: 'repeat',
    },

    consent: {
      say: () => CONSENT_QUESTION,
      expect: 'yesno',
      onInput: () => {
        setConsent(true);
        return { to: 'file' };
      },
      onNo: () => {
        setConsent(false);
        return { to: 'file' };
      },
      onUnclear: unclearYesNo('consent'),
      onSilence: 'repeat',
    },

    file: sayOnly(
      () => null,
      async (d, _i, fx) => {
        const n = fx.now();
        const chain = await buildChain(
          d.lines.map((l) => {
            const ids = l.speaker === 'lender' ? ruleTags(l.text) : [];
            return {
              at: l.at,
              who: l.speaker === 'lender' ? ('agent' as const) : l.speaker,
              kind: 'line' as const,
              text: l.text,
              ...(ids.length ? { ruleIds: ids } : {}),
            };
          }),
        );
        const lenderText = d.lines.filter((l) => l.speaker === 'lender').map((l) => l.text).join(' ');
        const r3 = d.rules.find((r) => r.id === 3);
        const slots: Slots = {
          lender: DEMO_LENDER,
          datetime: d.dt,
          agentSaid: lenderText,
          agentSaidQuoted: true,
          familyContacted: r3?.status === 'fail',
        };
        if (r3?.status === 'fail' && r3.evidence) slots.familyEvidence = r3.evidence;
        const v = verify({
          slots,
          rules: d.rules,
          source: 'call',
          consent: getConsent() === true,
          confirmed: true,
          evidence: d.lines,
          others: loadStore().complaints,
        });
        const c = buildComplaint({
          slots,
          rules: d.rules,
          now: n,
          seq: nextSeq(n),
          source: 'call',
          evidence: [...d.lines],
          status: v.tier === 3 ? 'रोकी गई (जाँच बाकी)' : 'भेजी गई (डेमो)',
          verification: v,
          chain,
          seal: sealOf(chain),
        });
        saveComplaint(c);
        updateCall(d.id, { complaintRef: c.ref });
        d.complaint = c;
        fx.setCall(view(d));
        fx.showLetter(c);
        return { to: 'filed' };
      },
    ),

    filed: sayOnly((d) => (d.complaint?.verification ? filedLine(d.complaint.verification) : null), () => ({ end: true })),
    clean: sayOnly(() => CLEAN_CALL, () => ({ end: true })),
    declined: sayOnly(() => DECLINED_CALL, () => ({ end: true })),
  },
};
