// Read-back text, reference numbers and the bilingual complaint letter.
import type { CallLine, Complaint, ComplaintStatus, EvidenceItem, EvidenceSeal, LoanType, RuleResult, Slots, Verification } from './types';
import { TIER_EN, TIER_HI } from './verify';
import { CALL_HOURS, brokenRules } from './rules';
import { EN_MONTHS, HI_MONTHS, formatDateTimeEn, formatDateTimeHi, ymd } from './parse/datetime';
import { numberToHindiWord } from './parse/numbers';

const joinHi = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} और ${xs[xs.length - 1]}`;

/** Short spoken name of each broken rule, specific to this complaint ("शाम 6 बजे के बाद फ़ोन"). */
function ruleNamesHi(slots: Slots, broken: RuleResult[]): string[] {
  const hours = CALL_HOURS[slots.loanType ?? 'microfinance'];
  const early = (slots.datetime?.hour ?? 12) < 12;
  const name: Record<number, string> = {
    1: early ? `सुबह ${hours.from / 60} बजे से पहले फ़ोन` : `शाम ${hours.to / 60 - 12} बजे के बाद फ़ोन`,
    2: 'धमकी या बेइज़्ज़ती',
    3: 'घरवालों या पड़ोसियों से संपर्क',
    4: 'बार-बार फ़ोन',
  };
  return broken.map((r) => name[r.id]);
}

const unpunct = (t: string) => t.trim().replace(/[\s।.!?,]+$/u, '');

/** Who did what, in her own words: the agent's quoted words, or her account. */
function agentPart(slots: Slots): string {
  const by = slots.lender ? `${slots.lender} के एजेंट` : 'एजेंट';
  if (!slots.agentSaid) return `${by} ने फ़ोन किया`;
  const said = unpunct(slots.agentSaid);
  return slots.agentSaidQuoted === false ? `${by} के बारे में आपने बताया, "${said}"` : `${by} ने कहा, "${said}"`;
}

/** What she said about family or neighbours, exactly; nothing assumed from a bare "हाँ". */
function familyPart(slots: Slots): string {
  if (slots.familyContacted !== true) return '';
  const ev = slots.familyEvidence ? unpunct(slots.familyEvidence) : '';
  if (!ev) return ' आपने बताया कि घर या पड़ोस में किसी से बात की गई।';
  if (slots.agentSaid && (slots.agentSaid.includes(ev) || ev.includes(slots.agentSaid))) return '';
  return ` घर-परिवार के बारे में आपने बताया, "${ev}"।`;
}

/** The day and time for the read-back, saying plainly what she couldn't tell. */
function whenSpoken(dt?: Slots['datetime']): string {
  if (!dt) return 'दिन और समय पता नहीं';
  const known = formatDateTimeHi(dt);
  if (dt.date === undefined) return `${known}, दिन पता नहीं`;
  if (dt.hour === undefined) return `${known}, समय पता नहीं`;
  return known;
}

/** The read-back question before filing: her own words, then exactly which rules they break. */
export function readBackText(slots: Slots, rules: RuleResult[]): string {
  const broken = brokenRules(rules);
  const count = slots.callCount !== undefined ? ` उस दिन ${slots.callCount} बार फ़ोन आया।` : '';
  const summary = `आपकी शिकायत: ${whenSpoken(slots.datetime)}, ${agentPart(slots)}।${familyPart(slots)}${count}`;
  const n = broken.length;
  if (n === 0) return `${summary} इसमें RBI का कोई नियम टूटा हुआ नहीं दिखता। फिर भी रिकॉर्ड सहेज दूँ?`;
  const which = n === 1 ? 'एक नियम' : `${numberToHindiWord(n)} नियमों`;
  return `${summary} यह RBI के ${which} के ख़िलाफ़ है: ${joinHi(ruleNamesHi(slots, broken))}। भेज दूँ?`;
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

const SPEAKER_HI: Record<CallLine['speaker'], string> = { gawah: 'गवाह', lender: 'एजेंट', borrower: 'मैं', unknown: 'कॉल पर' };
const SPEAKER_EN: Record<CallLine['speaker'], string> = { gawah: 'Gawah', lender: 'Agent', borrower: 'Borrower', unknown: 'On the call' };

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
  verification?: Verification;
  chain?: EvidenceItem[];
  seal?: EvidenceSeal;
};

const CHECK_WORD_HI = { pass: 'हुई', pending: 'बाकी', fail: 'नहीं' } as const;
const CHECK_WORD_EN = { pass: 'done', pending: 'pending', fail: 'failed' } as const;

/**
 * A filed (or saved) complaint, with Hindi and English letters addressed straight to the RBI Ombudsman
 * (copy to the microfinance SRO). The lender is not addressed and not told who complained.
 */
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

  const { verification } = args;
  const hi: string[] = [
    'सेवा में,',
    'RBI लोकपाल (एकीकृत लोकपाल योजना), शिकायत पोर्टल के माध्यम से',
    'प्रतिलिपि: माइक्रोफाइनेंस SRO (MFIN, सा-धन)',
    '',
    `शिकायत संख्या: ${ref}`,
    `तारीख: ${dateHi(now)}`,
    `विषय: ${lenderHi} के रिकवरी एजेंट द्वारा RBI नियमों के उल्लंघन की शिकायत`,
    '',
    'महोदय/महोदया,',
    `मैं ${lenderHi} की कर्ज़दार हूँ। उनके रिकवरी एजेंट के व्यवहार की शिकायत सीधे आपके पास दर्ज कर रही हूँ। बदले की कार्रवाई के डर से, लेंडर को इस शिकायत या मेरी पहचान की जानकारी नहीं दी गई है।`,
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
    'The RBI Ombudsman (Integrated Ombudsman Scheme), via the Complaint Management System',
    'Copy: Microfinance SRO (MFIN, Sa-Dhan)',
    '',
    `Complaint reference: ${ref}`,
    `Date: ${dateEn(now)}`,
    `Subject: Complaint against a recovery agent of ${lenderEn} for breaking RBI rules`,
    '',
    'Dear Sir/Madam,',
    `I am a borrower of ${lenderEn}. I am filing this complaint about the conduct of its recovery agent directly with you. To protect me from retaliation, the lender has not been told about this complaint or my identity.`,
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

  if (verification) {
    hi.push('', `गवाह की जाँच (${TIER_HI[verification.tier]}):`);
    en.push('', `Gawah's verification (${TIER_EN[verification.tier]}):`);
    for (const c of verification.checks) {
      hi.push(`- ${c.hi}: ${CHECK_WORD_HI[c.status]}`);
      en.push(`- ${c.en}: ${CHECK_WORD_EN[c.status]}`);
    }
  }

  const { seal, chain } = args;
  if (seal) {
    hi.push('', `सबूत की मुहर (${seal.algo} हैश चेन): ${seal.items} हिस्से, आख़िरी हैश ${seal.head}`);
    en.push('', `Evidence seal (${seal.algo} hash chain): ${seal.items} items, head ${seal.head}. Any later change to the evidence breaks this seal.`);
  }

  const when = slots.datetime?.date !== undefined && slots.datetime.hour !== undefined;
  hi.push(
    '',
    `कृपया अपनी जाँच में लेंडर की ${when ? `${whenHi} की ` : ''}रिकॉर्ड की गई वसूली कॉल देखें, मेरा नाम बताए बिना, और एजेंट पर कार्रवाई करें। मेरी पहचान लेंडर से गोपनीय रखें।`,
    '',
    `स्थिति: ${status}`,
    'डेमो: यह शिकायत असल में नहीं भेजी गई।',
    DEMO_FOOTER,
  );
  en.push(
    '',
    `Please verify this through a supervisory review of the lender's recorded recovery calls${when ? ` around ${whenEn}` : ''}, without disclosing my identity or that a complaint was made, and act against the agent. From 1 January 2027, RBI's directions of 6 August 2026 require lenders to record recovery calls and keep the recordings for six months.`,
    '',
    `Status: ${status === 'भेजी गई (डेमो)' ? 'Sent (demo)' : status === 'सहेजी गई' ? 'Saved' : 'Held: verification incomplete, not sent'}`,
    DEMO_FOOTER,
    'Note: this prototype demonstrates a proposed process. Under the current RBI Ombudsman scheme, a complaint must first go to the lender.',
  );

  const c: Complaint = {
    ref,
    createdAt: now.toISOString(),
    slots,
    rules,
    status,
    ...(verification ? { verification } : {}),
    ...(chain ? { chain } : {}),
    ...(seal ? { seal } : {}),
    letterHi: hi.join('\n'),
    letterEn: en.join('\n'),
    source,
  };
  if (lines.length) c.evidence = lines;
  return c;
}
