// Read-back text, reference numbers and the bilingual complaint letter.
import type { CallLine, Complaint, ComplaintStatus, LoanType, RuleResult, Slots } from './types';
import { brokenRules } from './rules';
import { EN_MONTHS, HI_MONTHS, formatDateTimeEn, formatDateTimeHi, ymd } from './parse/datetime';
import { numberToHindiWord } from './parse/numbers';
import { isDisclosureThreat, relationIn } from './parse/slots';

const joinHi = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} और ${xs[xs.length - 1]}`;

// Feminine relation words take "आपकी" ("आपकी सास को").
const FEMININE = new Set(['बहन', 'पत्नी', 'बेटी', 'सास', 'माँ', 'सहेली']);

/** Short spoken action per broken rule ("धमकी दी", "आपके भाई को फ़ोन किया"). */
function actionPhrases(slots: Slots, broken: RuleResult[]): string[] {
  const has = (id: number) => broken.some((r) => r.id === id);
  const out: string[] = [];
  if (has(2)) out.push('धमकी दी');
  if (has(3)) {
    const ev = [slots.familyEvidence, broken.find((r) => r.id === 3)?.evidence].filter(Boolean).join(' ');
    const rel = relationIn(ev) ?? 'घरवालों';
    const your = FEMININE.has(rel) ? 'आपकी' : 'आपके';
    if (isDisclosureThreat(ev)) out.push(has(2) ? `${your} ${rel} को बताने की बात कही` : `${your} ${rel} को बताने की धमकी दी`);
    else out.push(`${your} ${rel} को फ़ोन किया`);
  }
  if (has(4)) out.push('बार-बार फ़ोन किया');
  if (out.length === 0 && has(1)) {
    const h = slots.datetime?.hour ?? 0;
    out.push(h < 12 ? 'बहुत सुबह फ़ोन किया' : 'देर से फ़ोन किया');
  }
  return out;
}

/** The day and time for the read-back, saying plainly what she couldn't tell. */
function whenSpoken(dt?: Slots['datetime']): string {
  if (!dt) return 'दिन और समय पता नहीं';
  const known = formatDateTimeHi(dt);
  if (dt.date === undefined) return `${known}, दिन पता नहीं`;
  if (dt.hour === undefined) return `${known}, समय पता नहीं`;
  return known;
}

/** The read-back question before filing. */
export function readBackText(slots: Slots, rules: RuleResult[]): string {
  const broken = brokenRules(rules);
  const when = whenSpoken(slots.datetime);
  const who = slots.lender ? `${slots.lender} के एजेंट ने` : 'एजेंट ने';
  const actions = actionPhrases(slots, broken);
  const summary = `आपकी शिकायत: ${when ? `${when}, ` : ''}${who} ${actions.length ? joinHi(actions) : 'फ़ोन किया'}।`;
  const n = broken.length;
  if (n === 0) return `${summary} इसमें RBI का कोई नियम टूटा हुआ नहीं दिखता। फिर भी रिकॉर्ड सहेज दूँ?`;
  const count = n === 1 ? 'एक नियम' : `${numberToHindiWord(n)} नियमों`;
  return `${summary} यह RBI के ${count} के ख़िलाफ़ है। भेज दूँ?`;
}

/** GW-YYYYMMDD-NNN */
export function makeRef(now: Date, seq: number): string {
  const n = Number.isFinite(seq) && seq > 0 ? Math.floor(seq) : 1;
  return `GW-${ymd(now).replace(/-/g, '')}-${String(n).padStart(3, '0')}`;
}

// The rules that apply, by loan type (the 12 Aug 2022 circular excludes microfinance loans).
const RULEBOOK: Record<LoanType, { en: string; hi: string }> = {
  microfinance: {
    en: 'RBI rules on the conduct of recovery for microfinance loans (Regulatory Framework for Microfinance Loans, 2022, as carried into the RBI Responsible Business Conduct Directions, 2025)',
    hi: 'माइक्रोफाइनेंस लोन की वसूली से जुड़े भारतीय रिज़र्व बैंक (RBI) के नियम',
  },
  other: {
    en: 'RBI circular dated 12 August 2022, "Outsourcing of Financial Services - Responsibilities of regulated entities employing Recovery Agents"',
    hi: 'भारतीय रिज़र्व बैंक (RBI) का 12 अगस्त 2022 का रिकवरी एजेंटों से जुड़ा परिपत्र',
  },
};
export const DEMO_FOOTER = 'Demo prototype: this complaint was not actually sent.';

const SPEAKER_HI: Record<CallLine['speaker'], string> = { gawah: 'गवाह', lender: 'एजेंट', borrower: 'मैं' };
const SPEAKER_EN: Record<CallLine['speaker'], string> = { gawah: 'Gawah', lender: 'Agent', borrower: 'Borrower' };

function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const dateHi = (d: Date) => `${d.getDate()} ${HI_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const dateEn = (d: Date) => `${d.getDate()} ${EN_MONTHS[d.getMonth()]} ${d.getFullYear()}`;

type BuildArgs = {
  slots: Slots;
  rules: RuleResult[];
  now: Date;
  seq: number;
  source: 'spoken' | 'call';
  evidence?: CallLine[];
  status: ComplaintStatus;
};

/** A filed (or saved) complaint with Hindi and English letters to the lender's Grievance Redressal Officer. */
export function buildComplaint(args: BuildArgs): Complaint {
  const { slots, now, seq, source, evidence, status } = args;
  const rules = args.rules ?? [];
  const ref = makeRef(now, seq);
  const broken = brokenRules(rules);
  const lenderHi = slots.lender || '(लेंडर का नाम नहीं बताया गया)';
  const lenderEn = slots.lender || '(lender name not stated)';
  const whenHi = slots.datetime ? formatDateTimeHi(slots.datetime) : 'नहीं बताया गया';
  const whenEn = slots.datetime ? formatDateTimeEn(slots.datetime) : 'not stated';
  const famHi =
    slots.familyContacted === true ? `हाँ${slots.familyEvidence ? ` ("${slots.familyEvidence}")` : ''}` :
    slots.familyContacted === false ? 'नहीं' : 'नहीं बताया गया';
  const famEn =
    slots.familyContacted === true ? `Yes${slots.familyEvidence ? ` ("${slots.familyEvidence}")` : ''}` :
    slots.familyContacted === false ? 'No' : 'Not stated';
  const callsHi = slots.callCount !== undefined ? `${slots.callCount}` : 'नहीं बताई गई';
  const callsEn = slots.callCount !== undefined ? `${slots.callCount}` : 'Not stated';
  const lines = evidence ?? [];

  const hi: string[] = [
    'सेवा में,',
    'शिकायत निवारण अधिकारी (Grievance Redressal Officer),',
    lenderHi,
    '',
    `शिकायत संख्या: ${ref}`,
    `तारीख: ${dateHi(now)}`,
    `विषय: लोन रिकवरी एजेंट द्वारा RBI नियमों के उल्लंघन की शिकायत`,
    '',
    'महोदय/महोदया,',
    `मैं ${lenderHi} की कर्ज़दार हूँ। आपके रिकवरी एजेंट के व्यवहार की शिकायत दर्ज कर रही हूँ।`,
    '',
    `घटना का दिन और समय: ${whenHi}`,
    `एजेंट ने क्या कहा: ${slots.agentSaid ? `"${slots.agentSaid}"` : 'नहीं बताया गया'}`,
    `घरवालों/पड़ोसियों से संपर्क: ${famHi}`,
    `उस दिन कितनी बार फ़ोन आया: ${callsHi}`,
    `शिकायत का स्रोत: ${source === 'call' ? 'रिकॉर्ड की गई कॉल' : 'बोलकर दर्ज की गई शिकायत'}`,
    '',
  ];
  const en: string[] = [
    'To,',
    'The Grievance Redressal Officer,',
    lenderEn,
    '',
    `Complaint reference: ${ref}`,
    `Date: ${dateEn(now)}`,
    'Subject: Complaint against your loan recovery agent for breaking RBI rules',
    '',
    'Dear Sir/Madam,',
    `I am a borrower of ${lenderEn}. I am filing a complaint about the conduct of your recovery agent.`,
    '',
    `Date and time of incident: ${whenEn}`,
    `What the agent said: ${slots.agentSaid ? `"${slots.agentSaid}"` : 'Not stated'}`,
    `Family / neighbours contacted: ${famEn}`,
    `Number of calls that day: ${callsEn}`,
    `Source: ${source === 'call' ? 'recorded call' : 'spoken complaint'}`,
    '',
  ];

  const book = RULEBOOK[slots.loanType ?? 'microfinance'];
  if (broken.length) {
    hi.push(`टूटे हुए नियम (${book.hi} के अनुसार):`);
    en.push(`Rules broken (under the ${book.en}):`);
    broken.forEach((r, i) => {
      hi.push(`${i + 1}. ${r.titleHi}${r.evidence ? ` - सबूत: "${r.evidence}"` : ''}`);
      en.push(`${i + 1}. ${r.titleEn}${r.evidence ? ` - evidence: "${r.evidence}"` : ''}`);
    });
  } else {
    hi.push(`इस रिकॉर्ड में ${book.hi} का कोई नियम टूटा हुआ नहीं दिखा।`);
    en.push(`No breach of the ${book.en} was found in this record.`);
  }

  if (lines.length) {
    hi.push('', 'कॉल का रिकॉर्ड (सबूत):');
    en.push('', 'Call transcript (evidence):');
    for (const l of lines) {
      const t = clock(l.at);
      hi.push(`${t ? `[${t}] ` : ''}${SPEAKER_HI[l.speaker] ?? l.speaker}: ${l.text}`);
      en.push(`${t ? `[${t}] ` : ''}${SPEAKER_EN[l.speaker] ?? l.speaker}: ${l.text}`);
    }
  }

  hi.push(
    '',
    'कृपया इसकी जाँच करें, एजेंट पर कार्रवाई करें और 30 दिन के भीतर लिखित जवाब दें। जवाब न मिलने पर मैं RBI के पास शिकायत करूँगी।',
    '',
    `स्थिति: ${status}`,
    'डेमो: यह शिकायत असल में नहीं भेजी गई।',
    DEMO_FOOTER,
  );
  en.push(
    '',
    'Please investigate, take action against the agent and reply in writing within 30 days. If I do not get a reply, I will escalate to the RBI.',
    '',
    `Status: ${status === 'भेजी गई (डेमो)' ? 'Sent (demo)' : 'Saved'}`,
    DEMO_FOOTER,
  );

  const c: Complaint = {
    ref,
    createdAt: now.toISOString(),
    slots,
    rules,
    status,
    letterHi: hi.join('\n'),
    letterEn: en.join('\n'),
    source,
  };
  if (lines.length) c.evidence = lines;
  return c;
}
