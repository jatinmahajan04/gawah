// Live witness mode as an explicit state table. A real call is held on speaker next to the device;
// Gawah announces the recording, captures every line with its time, then asks her, line by line,
// whether each flagged line was the agent's. Her answers decide what counts as the agent's words.
import type { CallLine, CallRecord, Complaint, ParsedDateTime, RuleResult, Slots } from '../types';
import type { Effects, FlowDef, CallView, WitnessResult } from './types';
import { answerForSlot, extractPromise, formatPromiseHi } from '../parse/slots';
import { formatDateTimeHi, toLocalISO, ymd } from '../parse/datetime';
import { brokenRules } from '../rules';
import { buildComplaint } from '../complaint';
import { getConsent, loadStore, nextSeq, saveCall, saveComplaint, savePromise, setConsent, updateCall } from '../store';
import { buildChain, ruleTags, sealOf, type EvidenceDraft } from '../evidence';
import { filedLine, verify } from '../verify';
import { CLEAN_CALL, DECLINED_CALL, DISCLOSURE, callRules, callSummaryHi, sayOnly } from './call';
import { CONSENT_QUESTION } from './complaint';
import { bestOf, retry, unclearYesNo } from './runner';

export const WITNESS_INTRO = 'फ़ोन को स्पीकर पर रखकर पास रखिए। कॉल खत्म हो तो "कॉल खत्म" बोलिए या रोकिए बटन दबाइए।';
export const NOTHING_HEARD = 'कॉल में कुछ साफ़ सुनाई नहीं दिया। फ़ोन को स्पीकर पर रखकर पास रखिए और फिर कोशिश करें।';
export const NO_LIVE = 'इस ब्राउज़र में लाइव रिकॉर्डिंग नहीं हो सकती। Chrome में खोलें।';
export const LENDER_QUESTION = 'यह किस कंपनी की कॉल थी?';
/** At most this many flagged lines are confirmed with her, so the questions stay short. */
const MAX_ASK = 3;

export type WitnessData = {
  id: string;
  lines: CallLine[];
  recording: boolean;
  result?: WitnessResult;
  dt?: ParsedDateTime;
  /** Indexes into lines of flagged lines still to confirm with her. */
  queue: number[];
  lender?: string;
  promise: { amount?: number; date?: string; text: string } | null;
  promiseId?: string;
  rules: RuleResult[];
  complaint?: Complaint;
  ended: boolean;
};

/** A real clock time as a complete date-time (the call's start). */
function dtOf(d: Date): ParsedDateTime {
  const dt: ParsedDateTime = { date: ymd(d), hour: d.getHours(), minute: d.getMinutes(), ampmKnown: true, text: '' };
  dt.text = formatDateTimeHi(dt);
  return dt;
}

function view(d: WitnessData): CallView {
  return {
    scenario: 'live',
    lender: d.lender ?? 'लाइव कॉल',
    timeLabel: d.dt ? formatDateTimeHi(d.dt) : 'अभी',
    lines: [...d.lines],
    rules: d.rules.length ? d.rules : null,
    ended: d.ended,
    recording: d.recording,
    ...(d.complaint ? { complaintRef: d.complaint.ref } : {}),
  };
}

// In a live call only a line about paying is a promise ("कल बात करते हैं" is not).
const PAY = /दे\s?दूँ|दे\s?दूं|दूँगी|दूंगी|दूँगा|दूंगा|जमा|भर\s?दू|चुका|pay|de dung|jama|chuka/i;

const agentText = (d: WitnessData) => d.lines.filter((l) => l.speaker === 'lender').map((l) => l.text).join(' ');

function afterLines(d: WitnessData, fx: Effects) {
  d.rules = callRules(agentText(d), d.dt!);
  const n = fx.now();
  for (const l of d.lines) {
    if (l.speaker === 'lender' || l.speaker === 'gawah') continue;
    const p = extractPromise(l.text, { now: n });
    if (p && (p.amount !== undefined || PAY.test(l.text))) {
      d.promise = p;
      break;
    }
  }
  fx.setCall(view(d));
  if (d.promise) return { to: 'promiseConfirm' };
  return brokenRules(d.rules).length && !d.lender ? { to: 'askLender' } : { to: 'save' };
}

export const witnessFlow: FlowDef<WitnessData, void> = {
  name: 'call',
  initial: 'intro',
  init: (_o, fx) => {
    const d: WitnessData = { id: `live-${fx.now().getTime()}`, lines: [], recording: false, queue: [], promise: null, rules: [], ended: false };
    fx.setCall(view(d));
    return d;
  },
  states: {
    intro: sayOnly(() => WITNESS_INTRO, () => ({ to: 'disclosure' })),

    // Said aloud so the agent hears it through the phone's speaker.
    disclosure: sayOnly(
      () => DISCLOSURE,
      (d, _i, fx) => {
        d.lines.push({ speaker: 'gawah', text: DISCLOSURE, at: fx.now().toISOString() });
        fx.setCall(view(d));
        return { to: 'recording' };
      },
    ),

    recording: sayOnly(
      () => null,
      async (d, _i, fx) => {
        if (!fx.recordCall) return { to: 'unsupported' };
        d.recording = true;
        fx.setCall(view(d));
        const res = await fx.recordCall((text) => {
          d.lines.push({ speaker: 'unknown', text, at: fx.now().toISOString() });
          fx.setCall(view(d));
        });
        d.result = res;
        d.recording = false;
        d.ended = true;
        d.dt = dtOf(new Date(res.startedAt));
        fx.setCall(view(d));
        const heard = d.lines.filter((l) => l.speaker === 'unknown');
        if (!heard.length) return res.error ? { to: 'unsupported' } : { to: 'nothingHeard' };
        d.queue = d.lines
          .map((l, i) => (l.speaker === 'unknown' && ruleTags(l.text).length ? i : -1))
          .filter((i) => i >= 0)
          .slice(0, MAX_ASK);
        return d.queue.length ? { to: 'askWho' } : afterLines(d, fx);
      },
    ),

    askWho: {
      say: (d) => `कॉल में सुना: "${d.lines[d.queue[0]]?.text ?? ''}"। क्या यह एजेंट ने कहा था?`,
      expect: 'yesno',
      onInput: (d, _i, fx) => {
        d.lines[d.queue.shift()!].speaker = 'lender';
        fx.setCall(view(d));
        return d.queue.length ? { to: 'askWho' } : afterLines(d, fx);
      },
      onNo: (d, _i, fx) => {
        d.lines[d.queue.shift()!].speaker = 'borrower';
        fx.setCall(view(d));
        return d.queue.length ? { to: 'askWho' } : afterLines(d, fx);
      },
      onUnclear: unclearYesNo('askWho'),
      onSilence: 'repeat',
    },

    promiseConfirm: {
      say: (d) => `${formatPromiseHi(d.promise ?? { text: '' })} सही है?`,
      expect: 'yesno',
      onInput: (d, _i, fx) => {
        const n = fx.now();
        d.promiseId = `P-${n.getTime()}`;
        savePromise({ id: d.promiseId, ...d.promise!, callId: d.id, confirmed: true, createdAt: n.toISOString() });
        return brokenRules(d.rules).length && !d.lender ? { to: 'askLender' } : { to: 'save' };
      },
      onNo: (d) => {
        d.promise = null;
        return brokenRules(d.rules).length && !d.lender ? { to: 'askLender' } : { to: 'save' };
      },
      onUnclear: unclearYesNo('promiseConfirm'),
      onSilence: 'repeat',
    },

    askLender: {
      say: () => LENDER_QUESTION,
      expect: 'free',
      onInput: (d, input, fx) => {
        const name = bestOf(input.alts, (t) => answerForSlot('lender', t, { now: fx.now() })).lender;
        if (name) d.lender = name;
        fx.setCall(view(d));
        return { to: 'save' };
      },
      onUnclear: retry,
      onSilence: 'repeat',
      onNo: null,
    },

    save: sayOnly(
      () => null,
      (d, _i, fx) => {
        const rec: CallRecord = {
          id: d.id,
          scenario: 'live',
          lender: d.lender ?? '',
          startedAt: toLocalISO(new Date(d.result!.startedAt)),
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
      say: (d) => `${callSummaryHi(d.rules, d.dt!)} शिकायत भेज दूँ?`,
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
        const drafts: EvidenceDraft[] = d.lines.map((l) => {
          const ids = l.speaker === 'lender' ? ruleTags(l.text) : [];
          const who = l.speaker === 'lender' ? 'agent' : l.speaker;
          return { at: l.at, who, kind: 'line', text: l.text, ...(ids.length ? { ruleIds: ids } : {}) };
        });
        const audio = d.result?.audio;
        if (audio)
          drafts.push({ at: d.result!.endedAt, who: 'gawah', kind: 'audio', text: `कॉल की आवाज़ (${audio.mime}, ${audio.bytes} bytes)`, audioHash: audio.hash });
        const chain = await buildChain(drafts);
        const r3 = d.rules.find((r) => r.id === 3);
        const slots: Slots = { datetime: d.dt!, agentSaid: agentText(d), agentSaidQuoted: true, familyContacted: r3?.status === 'fail' };
        if (d.lender) slots.lender = d.lender;
        if (r3?.status === 'fail' && r3.evidence) slots.familyEvidence = r3.evidence;
        const v = verify({ slots, rules: d.rules, source: 'call', consent: getConsent() === true, confirmed: true, evidence: d.lines, others: loadStore().complaints });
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
    nothingHeard: sayOnly(() => NOTHING_HEARD, () => ({ end: true })),
    unsupported: sayOnly(() => NO_LIVE, () => ({ end: true })),
  },
};
