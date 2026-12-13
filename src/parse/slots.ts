// Slot filling for a spoken complaint, plus keyword finders shared with rules.ts.
import type { LoanType, ParsedDateTime, RequiredSlot, Slots } from '../types';
import { normalizeHi, parseNumberAt, tokenize } from './numbers';
import { isDateTimeWord, parseDateTime } from './datetime';
import { parseYesNo } from './yesno';
import { loadLearned } from '../learned';

export const QUESTIONS: Record<RequiredSlot, string> = {
  lender: 'किस कंपनी से लोन लिया है?',
  datetime: 'कॉल किस दिन और कितने बजे आई थी?',
  agentSaid: 'एजेंट ने क्या कहा?',
  familyContacted: 'क्या उन्होंने घर में या पड़ोस में किसी और से बात की?',
};

// ---------- clause + keyword helpers ----------

/** Split into clauses on sentence punctuation, commas (not inside "2,000") and और / aur / लेकिन. */
export function splitClauses(text: string): string[] {
  return String(text ?? '')
    .split(/[।॥!?;\n]+|\.(?!\d)|,(?!\d)|\s+(?:और|aur|lekin|लेकिन|but|and)\s+/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

type Phrase = { words: string[]; display?: string };
const toPhrases = (list: string, display?: string): Phrase[] =>
  list.split('|').map((p) => ({ words: tokenize(p).map((t) => t.norm), display }));

/** First token index where the phrase starts, or -1. */
function findPhrase(ws: string[], p: string[]): number {
  if (p.length === 0) return -1;
  for (let i = 0; i + p.length <= ws.length; i++) {
    if (p.every((w, k) => ws[i + k] === w)) return i;
  }
  return -1;
}

// Strong phrases can only mean a threat or abuse. Weak words can be innocent ("मैं पुलिस के पास गई थी",
// "घर आकर प्यार से बात की"), so on their own they never record a threat: see scanThreat.
const STRONG_THREATS = [
  'धमकी|धमकियां|धमकाया|धमकाने|धमका|dhamki|dhamkiyan|dhamkaya|threat|threatened|threatening',
  'बेइज़्ज़ती|बेइज्जती|बेइजती|बेज्जती|beizzati|beizzati|beijjati|bejjati|bezzati|insult',
  'उठा लेंगे|उठा ले जाएंगे|उठा ले जायेंगे|उठवा लेंगे|utha lenge|utha le jayenge|uthwa lenge',
  'गाली|गालियां|गालियाँ|गाली गलौज|gaali|gaaliyan|galiyan|gali di|gali de|gali diya|abuse|abused|abusive',
  'मारेंगे|मार देंगे|मार डालेंगे|मारूंगा|मार दूंगा|मार डालूंगा|मारेगा|मारेगी|पीटेंगे|पीटूंगा|पिटाई|जान से मार|हाथ पैर तोड़|हड्डी तोड़|हाथ उठा|marenge|maarenge|maar denge|mar denge|maar dalenge|marunga|maarunga|maar dunga|pitai|peetenge|kill|beat|hit you',
  'बर्बाद|barbad|तोड़ देंगे|tod denge',
];
const WEAK_THREATS = [
  'पुलिस|police|जेल|jail',
  'घर आएंगे|घर आयेंगे|घर आ जाएंगे|घर आ जायेंगे|घर आकर|घर पर आकर|घर पे आकर|घर आके|घर आ के|ghar aayenge|ghar aaenge|ghar ayenge|ghar aa jayenge|ghar aakar|ghar akar|ghar aake|ghar pe aake|ghar par aakar',
  'सबके सामने|sabke saamne|sabke samne',
  'बेइज़्ज़त|बेइज्जत|beizzat|इज़्ज़त|इज्जत|izzat|ijjat',
  'देख लेंगे|देख लूंगा|dekh lenge|dekh lunga|चोर|chor',
];
const STRONG_PHRASES = toPhrases(STRONG_THREATS.join('|'));
const WEAK_PHRASES = toPhrases(WEAK_THREATS.join('|'));
export const THREAT_PHRASES: Phrase[] = [...STRONG_PHRASES, ...WEAK_PHRASES];

const FAMILY: [string, string][] = [
  ['भाई|भाइयों|bhai|brother', 'भाई'],
  ['भैया|bhaiya', 'भैया'],
  ['बहन|बहनों|दीदी|behen|bahan|didi|sister', 'बहन'],
  ['पति|pati|husband', 'पति'],
  ['पत्नी|wife', 'पत्नी'],
  ['पड़ोसी|पडोसी|padosi|neighbour|neighbor|neighbours|neighbors', 'पड़ोसी'],
  ['पड़ोसियों|पडोसियों|padosiyon', 'पड़ोसियों'],
  ['घरवाले|घरवालों|घर वाले|घर वालों|gharwale|gharwalon|ghar wale|ghar walon|परिवार|parivar|family|फैमिली', 'घरवालों'],
  ['रिश्तेदार|रिश्तेदारों|rishtedar|rishtedaar|rishtedaron|relative|relatives', 'रिश्तेदारों'],
  ['बेटा|बेटे|beta|bete|son', 'बेटे'],
  ['बेटी|beti|daughter', 'बेटी'],
  ['सास|saas', 'सास'],
  ['ससुर|sasur', 'ससुर'],
  ['पापा|पिताजी|papa|father', 'पापा'],
  ['माँ|मम्मी|माता|maa|mummy|mother', 'माँ'],
  ['दोस्त|दोस्तों|dost|doston|friend|friends', 'दोस्तों'],
  ['सहेली|saheli', 'सहेली'],
];
export const FAMILY_PHRASES: Phrase[] = FAMILY.flatMap(([list, display]) => toPhrases(list, display));

/** Future "we will tell (them)" threats. */
export const DISCLOSE_PHRASES: Phrase[] = toPhrases(
  'बता देंगे|बता देगा|बता दूंगा|बता दूँगा|बताएंगे|बताएँगे|बतायेंगे|सबको बता|bata denge|bata dega|bata dunga|batayenge|sabko bata',
);

// Token prefixes that mean someone was contacted.
const CONTACT_STEMS = [
  'फोन', 'phone', 'कॉल', 'काल', 'call', 'बता', 'bata', 'बोल', 'bol', 'कह', 'kaha', 'मिल', 'mil', 'गया', 'गए', 'गये',
  'gaya', 'gaye', 'पहुंच', 'pahunch', 'मैसेज', 'message', 'msg', 'sms', 'whatsapp', 'व्हाट्स', 'बात', 'baat', 'धमका',
  'dhamka', 'गाली', 'gaali', 'पूछ', 'pooch', 'puch', 'संपर्क', 'contact', 'ढूंढ',
].map(normalizeHi);
const NEG = new Set(['नहीं', 'नही', 'ना', 'न', 'मत', 'nahi', 'nahin', 'nhi', 'not', 'never'].map(normalizeHi));

const SUBCLAUSE = new Set(['कि', 'की', 'ki', 'that', 'क्योंकि', 'kyunki', 'तो', 'वरना', 'varna'].map(normalizeHi));

export type PhraseHit = { clause: string; index: number; phrase: Phrase; words: string[] };

/** First clause containing any of the phrases. */
export function findInClauses(text: string, phrases: Phrase[]): PhraseHit | null {
  for (const clause of splitClauses(text)) {
    const ws = tokenize(clause).map((t) => t.norm);
    let best: PhraseHit | null = null;
    for (const p of phrases) {
      const i = findPhrase(ws, p.words);
      if (i >= 0 && (!best || i < best.index)) best = { clause, index: i, phrase: p, words: ws };
    }
    if (best) return best;
  }
  return null;
}

// "धमकी नहीं दी" is not a threat; "पैसे दो नहीं तो पुलिस" is ("नहीं तो" = otherwise).
const THREAT_STOP = new Set(['कि', 'ki', 'that', 'क्योंकि', 'kyunki', 'वरना', 'varna'].map(normalizeHi));
function negatedAt(ws: string[], end: number): boolean {
  for (let k = end; k < Math.min(ws.length, end + 3); k++) {
    if (THREAT_STOP.has(ws[k])) return false;
    if (NEG.has(ws[k]) && ws[k + 1] !== 'तो' && ws[k + 1] !== 'to') return true;
  }
  return false;
}

/** The first clause with one of these phrases, not negated, or null. */
function threatIn(text: string, phrases: Phrase[]): string | null {
  for (const clause of splitClauses(text)) {
    const ws = tokenize(clause).map((t) => t.norm);
    for (const p of phrases) {
      for (let i = 0; i + p.words.length <= ws.length; i++) {
        if (p.words.length && p.words.every((w, k) => ws[i + k] === w) && !negatedAt(ws, i + p.words.length)) return clause;
      }
    }
  }
  return null;
}

/** The clause with a threat / abuse word of either strength that is not negated, or null. */
export function findThreat(text: string): string | null {
  return threatIn(text, THREAT_PHRASES);
}

// "पैसे दो नहीं तो…", "वरना…", "किस्त नहीं दी तो…": the condition that turns a weak word into a threat.
const OR_ELSE = new RegExp(
  normalizeHi(
    '(?:नहीं|नही)\\s+तो|वरना|nahi\\s+to|varna|warna|' +
      '(?:नहीं|नही|nahi)\\s+(?:दिए|दिये|दिया|दी|दोगे|दोगी|भरी|भरा|भरे|भरोगे|भरोगी|चुकाया|चुकाई|चुकाए|लौटाया|लौटाए|diye|diya|di|doge|bhari|bhara|bharoge)\\s+(?:तो|to)',
  ),
);

/** The phrase occurs in the text and is not negated. */
export function hasPhrase(text: string, phrase: string): boolean {
  return threatIn(text, toPhrases(phrase)) !== null;
}

export type ThreatScan = { level: 'strong' | 'weak' | 'none'; clause: string | null };

/** How sure the rules are: a strong phrase (or a weak word with "or else") is a threat; a weak word alone is not. */
export function scanThreat(text: string): ThreatScan {
  const strong = threatIn(text, STRONG_PHRASES) ?? threatIn(text, toPhrases(loadLearned().join('|')));
  if (strong) return { level: 'strong', clause: strong };
  let weak: string | null = null;
  for (const sentence of String(text ?? '').split(/[।॥!?\n]+|\.(?!\d)/)) {
    const hit = threatIn(sentence, WEAK_PHRASES);
    if (!hit) continue;
    if (OR_ELSE.test(normalizeHi(sentence))) return { level: 'strong', clause: sentence.trim() };
    weak ??= hit;
  }
  return weak ? { level: 'weak', clause: weak } : { level: 'none', clause: null };
}

// "भाई साहब, पैसे दो" / "बहन जी" address the listener; "मेरे भाई साहब को" is still family.
const HONORIFIC = new Set(['साहब', 'साहिब', 'sahab', 'saheb', 'sahib', 'जी', 'ji'].map(normalizeHi));
const POSSESSIVE = new Set(
  ['मेरे', 'मेरी', 'मेरा', 'आपके', 'आपकी', 'आपका', 'तुम्हारे', 'तुम्हारी', 'तुम्हारा', 'तेरे', 'तेरी', 'हमारे', 'हमारी',
    'उसके', 'उसकी', 'उनके', 'उनकी', 'mere', 'meri', 'mera', 'aapke', 'apke', 'tumhare', 'tere', 'hamare', 'uske', 'unke'].map(normalizeHi),
);

/** Earliest family word in a token list, ignoring forms of address. */
function familyHit(ws: string[]): { index: number; display?: string } | null {
  let best: { index: number; display?: string } | null = null;
  for (const p of FAMILY_PHRASES) {
    for (let i = 0; i + p.words.length <= ws.length && (!best || i < best.index); i++) {
      if (!p.words.length || !p.words.every((w, k) => ws[i + k] === w)) continue;
      const vocative = HONORIFIC.has(ws[i + p.words.length] ?? '') && !POSSESSIVE.has(ws[i - 1] ?? '');
      if (!vocative) {
        best = { index: i, display: p.display };
        break;
      }
    }
  }
  return best;
}

/**
 * Family / third-party contact. strict: a family word needs a contact verb ("भाई को फ़ोन किया") or a
 * disclosure threat ("बता देंगे"); loose (rules): any family word counts. A negation after the family word
 * ("भाई को फ़ोन नहीं किया") gives contacted false.
 */
export function findFamily(
  text: string,
  opts: { strict?: boolean } = {},
): { contacted: boolean; evidence: string; relation?: string } | null {
  let negative: { contacted: boolean; evidence: string; relation?: string } | null = null;
  for (const clause of splitClauses(text)) {
    const ws = tokenize(clause).map((t) => t.norm);
    const fam = familyHit(ws);
    const disclose = DISCLOSE_PHRASES.some((p) => findPhrase(ws, p.words) >= 0);
    if (!fam) {
      if (disclose) return { contacted: true, evidence: clause };
      continue;
    }
    // Negation right after the family word, before a "कि ..." sub-clause ("भाई को बता देंगे कि लोन नहीं चुकाया").
    const after = ws.slice(fam.index + 1, fam.index + 6);
    const stop = after.findIndex((w) => SUBCLAUSE.has(w));
    if ((stop < 0 ? after : after.slice(0, stop)).some((w) => NEG.has(w))) {
      negative ??= { contacted: false, evidence: clause, relation: fam.display };
      continue;
    }
    const contact = disclose || ws.some((w) => CONTACT_STEMS.some((s) => w.startsWith(s)));
    if (!opts.strict || contact) return { contacted: true, evidence: clause, relation: fam.display };
  }
  return negative;
}

/** Relation word to read back ("भाई"), from evidence text. */
export function relationIn(text: string): string | undefined {
  for (const clause of splitClauses(text)) {
    const hit = familyHit(tokenize(clause).map((t) => t.norm));
    if (hit) return hit.display;
  }
  return undefined;
}

/** True when the text threatens to tell someone in future ("बता देंगे"), rather than having called them. */
export function isDisclosureThreat(text: string): boolean {
  return findInClauses(text, DISCLOSE_PHRASES) !== null;
}

// ---------- lender ----------

const LENDER_KEYS: [string, string][] = [
  ['माइक्रोफाइनेंस|माइक्रोफ़ाइनेंस|microfinance', 'माइक्रोफाइनेंस'],
  ['फाइनेंस|फ़ाइनेंस|फायनेंस|फाइनैंस|फ़ाइनैंस|finance', 'फाइनेंस'],
  ['बैंक|bank', 'बैंक'],
  ['कैपिटल|capital', 'कैपिटल'],
  ['क्रेडिट|credit', 'क्रेडिट'],
  ['फिनकॉर्प|फिनकोर्प|fincorp', 'फिनकॉर्प'],
];
const LENDER_KEY = new Map<string, string>();
LENDER_KEYS.forEach(([list, d]) => list.split('|').forEach((w) => LENDER_KEY.set(normalizeHi(w), d)));

// Romanised demo / common words shown in Devanagari.
const TRANSLIT: Record<string, string> = { savera: 'सवेरा', saveraa: 'सवेरा', sawera: 'सवेरा' };

const FILLER = new Set(
  [
    'मैंने', 'मैने', 'मेरा', 'मेरी', 'मेरे', 'मुझे', 'से', 'ने', 'का', 'की', 'के', 'को', 'है', 'हैं', 'था', 'थी', 'और',
    'एजेंट', 'लोन', 'कर्ज', 'कर्जा', 'लिया', 'ली', 'वाले', 'वालों', 'उस', 'उसने', 'ये', 'यह', 'वो', 'वह', 'कंपनी',
    'में', 'नाम', 'उसका', 'जी', 'हां', 'तो', 'एक', 'भी', 'पर', 'मैं', 'हम', 'हमने', 'लिए',
    'maine', 'mera', 'meri', 'mere', 'mujhe', 'se', 'ne', 'ka', 'ki', 'ke', 'ko', 'hai', 'tha', 'thi', 'aur', 'agent',
    'loan', 'liya', 'li', 'wale', 'walon', 'company', 'from', 'the', 'a', 'i', 'my', 'took', 'name', 'naam', 'ji',
    'haan', 'to', 'ek', 'main', 'mai', 'hum', 'liye',
    // "नहीं, सवेरा फाइनेंस" and "फोन आया सवेरा फाइनेंस से": not part of the company's name.
    'नहीं', 'नही', 'ना', 'nahi', 'nahin', 'no', 'आया', 'आई', 'आए', 'aaya', 'aayi',
  ].map(normalizeHi),
);

function displayWord(raw: string): string {
  const n = normalizeHi(raw);
  return LENDER_KEY.get(n) ?? TRANSLIT[n] ?? raw;
}

/** "Savera Finance" -> "सवेरा फाइनेंस": 1-2 name words before a lender keyword. */
export function findLender(text: string): string | undefined {
  const toks = tokenize(text);
  for (let i = 0; i < toks.length; i++) {
    if (!LENDER_KEY.has(toks[i].norm)) continue;
    const name: string[] = [];
    for (let k = i - 1; k >= 0 && name.length < 2; k--) {
      const w = toks[k].norm;
      if (FILLER.has(w) || LENDER_KEY.has(w) || /^\d/.test(w) || isDateTimeWord(w) || toks[k + 1].brk) break;
      name.unshift(displayWord(toks[k].raw));
    }
    // "माइक्रोफाइनेंस बैंक" style suffixes
    const tail = [toks[i]];
    if (toks[i + 1] && LENDER_KEY.has(toks[i + 1].norm)) tail.push(toks[i + 1]);
    if (name.length > 0) return [...name, ...tail.map((t) => displayWord(t.raw))].join(' ');
  }
  return undefined;
}

// ---------- she does not want to file ----------

/** "मुझे शिकायत नहीं दर्ज करवानी", "नहीं करनी", "रहने दो", "cancel": stop taking the complaint. */
const STOP_RE = new RegExp(
  [
    '(?:नहीं|नही|ना)\\s+(?:दर्ज\\s+)?(?:करवानी|करवाना|करानी|कराना|करनी|करना|लिखवानी|लिखवाना)(?![\\p{L}\\p{M}])',
    'दर्ज\\s+(?:नहीं|नही)\\s+(?:करवानी|करवाना|करानी|कराना|करनी|करना)',
    '(?:शिकायत|कंप्लेंट|कम्प्लेंट|complaint)\\s+(?:नहीं|नही)\\s+(?:चाहिए|करनी|करना|करवानी|करवाना)',
    'रहने\\s+(?:दो|दीजिए|दीजिये)',
    'छोड़\\s+(?:दो|दीजिए|दीजिये)',
    '(?:^|\\s)(?:cancel|stop)(?:\\s|$)',
    'nahi\\s+(?:karni|karwani|karna|karwana)',
    'rehne\\s+do',
  ].join('|'),
  'iu',
);
// "एजेंट ने कहा शिकायत नहीं करनी वरना…" is the agent's threat she is reporting, not her wish to stop.
const REPORTED_RE = /उसने|उन्होंने|एजेंट|agent|वसूली|रिकवरी|धमकी|वरना|नहीं\s+तो|varna/iu;
export function wantsToStop(text: string): boolean {
  const t = String(text ?? '');
  return STOP_RE.test(t) && !REPORTED_RE.test(t);
}
// Words that are never part of a company name.
const NOT_LENDER = new Set(
  ['शिकायत', 'कंप्लेंट', 'complaint', 'दर्ज', 'करवानी', 'करवाना', 'करानी', 'करनी', 'करना', 'चाहिए', 'चाहता', 'चाहती', 'मुझे', 'मैं', 'मेरी', 'मेरा'].map(
    normalizeHi,
  ),
);

// ---------- agent's words ----------

const SAID_RE =
  /(?<![\p{L}\p{M}])(?:धमकी\s+दी\s+कि|धमकी\s+दी\s+की|कहा\s+कि|कहा\s+की|बोला\s+कि|बोला\s+की|बोले\s+कि|बोली\s+कि|कहने\s+लगा\s+कि|kaha\s+ki|kaha\s+ke|kaha\s+k|bola\s+ki|bola\s+ke|bole\s+ki|boli\s+ki|said\s+that|told\s+me\s+that|कहा|बोला|बोले|बोली|kaha|bola|bole|said)(?![\p{L}\p{M}])/iu;
const SAID_END_RE =
  /,\s*(?:और|aur|and)(?![\p{L}\p{M}])|\s(?:और|aur)\s+(?:मेरे|मेरी|मेरा|मुझे|mere|meri|mera|mujhe)(?![\p{L}\p{M}])|[।!?\n]|\.(?!\d)/iu;
const TRIM_RE = /^[\s"'“”‘’:,\-–—]+|[\s"'“”‘’:,.।\-–—]+$/g;

/** What the agent said: text after "कहा कि" etc., else the clause with a threat word. */
// Words that carry no fact on their own ("एजेंट ने", "फ़ोन किया था").
const FILLER_WORDS = new Set(
  ('एजेंट|agent|ने|ne|कहा|kaha|बोला|बोले|बोली|bola|bole|कि|ki|की|का|के|ka|ke|मुझे|मुझको|mujhe|हमें|hame|हमको|' +
    'फोन|फ़ोन|phone|call|कॉल|किया|kiya|करके|karke|कर|kar|था|थी|थे|tha|thi|है|हैं|hai|आया|आई|aaya|aayi|वो|vo|wo|उसने|' +
    'usne|उन्होंने|unhone|से|se|को|ko|तो|to|और|aur|भी|bhi|बहुत|bahut|जी|ji|हाँ|हां|haan|बस|bas|कुछ|kuch|एक|ek|बात|baat|' +
    'मैं|main|मेरे|mere|मेरी|meri|लोन|loan|कंपनी|company|वाले|wale|वाला|wala').split('|').map(normalizeHi),
);

/** Does this answer say anything (a threat, a family contact, or at least two real words)? */
export function hasSubstance(text: string): boolean {
  const s = String(text ?? '');
  if (findThreat(s) || findFamily(s)?.contacted) return true;
  return tokenize(s).filter((t) => !FILLER_WORDS.has(t.norm) && !/^\d+$/.test(t.norm)).length >= 2;
}

/** Does this say anything beyond that a call came: who, when and "फ़ोन आया" are taken out first. */
export function saysMoreThanACall(text: string, lender = ''): boolean {
  if (findThreat(text) || findFamily(text)?.contacted) return true;
  const known = new Set(tokenize(`${lender} फाइनेंस सवेरा पहले बाद आया आई आए दिन`).map((t) => t.norm));
  const rest = tokenize(text).filter((t) => !known.has(t.norm) && !isDateTimeWord(t.norm) && !/^[\d:.]+$/.test(t.norm));
  return hasSubstance(rest.map((t) => t.raw).join(' '));
}

/** The agent's words after "कहा कि" (quoted), else the clause with a threat in her account. */
export function findAgentWords(text: string): { text: string; quoted: boolean } | undefined {
  const s = String(text ?? '');
  const m = SAID_RE.exec(s);
  if (m) {
    const rest = s.slice(m.index + m[0].length);
    const end = SAID_END_RE.exec(rest);
    const quote = (end ? rest.slice(0, end.index) : rest).replace(TRIM_RE, '').slice(0, 300);
    if (quote && hasSubstance(quote)) return { text: quote, quoted: true };
  }
  const t = findThreat(s);
  return t ? { text: tidyStatement(t), quoted: false } : undefined;
}

// Her framing around the story ("मेरी जो शिकायत थी जिसमें …", "… वह शिकायत मुझे दर्ज करानी है") is not what
// happened; the read-back should quote only the part about the agent.
const LEAD_RE = /^.*?(?:शिकायत|शिकायते|complaint|बात)\s*(?:थी|है|था|हैं)?\s*(?:,\s*)?(?:जिसमें|जिसमे|जिस में|jisme|jismein|jis me)\s+/i;
const TAIL_RE =
  /\s*(?:,\s*)?(?:(?:वह|वो|यह|ये|इसकी|उसकी|इस|उस)\s+)?(?:(?:मुझे|मेरी|मैं|मुझको|हमें)\s+)?(?:शिकायत|complaint|रिपोर्ट|report)\s+(?:मुझे\s+)?(?:दर्ज|करनी|करना|करवानी|करानी|कराना|लिखवानी|लिखानी|darj|karni|karwani|karani|likhwani)(?:\s.*)?$/i;
const META_HEAD_RE = /^(?:मुझे|मैं|मैंने|हमें)\s+(?:एक\s+)?(?:शिकायत|complaint)\s+(?:दर्ज\s+)?(?:करनी|करना|करवानी|करानी|करवाना|करती|करता)\s+(?:है|हूँ|हूं|थी)\s*(?:,\s*)?(?:कि\s+)?/i;

export function tidyStatement(clause: string): string {
  let t = clause.trim();
  t = t.replace(META_HEAD_RE, '').replace(LEAD_RE, '').replace(TAIL_RE, '').trim();
  t = t.replace(/^(?:कि|ki)\s+/i, '').trim();
  // Keep her full clause if trimming lost the threat itself.
  return t && findThreat(t) ? t : clause.trim();
}

export function findAgentSaid(text: string): string | undefined {
  return findAgentWords(text)?.text;
}

// ---------- call count ----------

const COUNT_WORDS = new Set(
  ['बार', 'baar', 'bar', 'times', 'दफा', 'dafa', 'कॉल', 'call', 'calls', 'कॉल्स', 'फ़ोन', 'phone', 'phones'].map(normalizeHi),
);

/** "तीन बार फ़ोन आया" -> 3. */
export function findCallCount(text: string): number | undefined {
  const toks = tokenize(text);
  for (let i = 0; i < toks.length; i++) {
    const r = parseNumberAt(toks, i);
    if (!r) continue;
    if (Number.isInteger(r.value) && r.value >= 1 && r.value < 100 && COUNT_WORDS.has(toks[r.end]?.norm ?? '')) {
      return r.value;
    }
    i = r.end - 1;
  }
  return undefined;
}

// ---------- public slot API ----------

/** Everything found in one complaint utterance. */
// Products outside microfinance switch the calling-hours rulebook; everything else stays microfinance.
const OTHER_LOAN = toPhrases(
  'क्रेडिट कार्ड|credit card|पर्सनल लोन|personal loan|होम लोन|home loan|घर का लोन|गोल्ड लोन|gold loan|सोने पर लोन|' +
    'कार लोन|car loan|गाड़ी का लोन|बाइक लोन|bike loan|बाइक का लोन|एजुकेशन लोन|education loan|मोबाइल का लोन|mobile loan',
);

export function findLoanType(text: string): LoanType | undefined {
  return findInClauses(String(text ?? ''), OTHER_LOAN) ? 'other' : undefined;
}

export function extractSlots(text: string, opts: { now: Date }): Slots {
  const s = String(text ?? '');
  const out: Slots = {};
  const lender = findLender(s);
  if (lender) out.lender = lender;
  const dt = parseDateTime(s, { now: opts.now, mode: 'past' });
  if (dt) out.datetime = dt;
  const said = findAgentWords(s);
  if (said) {
    out.agentSaid = said.text;
    out.agentSaidQuoted = said.quoted;
  }
  const fam = findFamily(s, { strict: true });
  if (fam) {
    out.familyContacted = fam.contacted;
    out.familyEvidence = fam.evidence;
  }
  const count = findCallCount(s);
  if (count !== undefined) out.callCount = count;
  const loanType = findLoanType(s);
  if (loanType) out.loanType = loanType;
  return out;
}

const NOBODY = toPhrases(
  'किसी से नहीं|किसी को नहीं|किसी को भी नहीं|किसी से भी नहीं|kisi se nahi|kisi ko nahi|kisi ko bhi nahi|nobody|no one',
);

const DONT_KNOW = toPhrases(
  'पता नहीं|नहीं पता|याद नहीं|नहीं याद|मालूम नहीं|नहीं मालूम|भूल गई|भूल गया|pata nahi|nahi pata|yaad nahi|malum nahi|dont know',
);

/** Interpret the reply to the question for one slot. */
export function answerForSlot(slot: RequiredSlot, text: string, opts: { now: Date }): Partial<Slots> {
  const s = String(text ?? '').trim();
  if (!s) return {};
  switch (slot) {
    case 'lender': {
      const found = findLender(s);
      if (found) return { lender: found };
      if (findInClauses(s, DONT_KNOW) || wantsToStop(s)) return {};
      const words = tokenize(s).filter((t) => !FILLER.has(t.norm) && !NOT_LENDER.has(t.norm));
      return words.length ? { lender: words.map((t) => displayWord(t.raw)).join(' ') } : {};
    }
    case 'datetime': {
      const dt = parseDateTime(s, { now: opts.now, mode: 'past' });
      return dt ? { datetime: dt } : {};
    }
    case 'agentSaid': {
      const quote = SAID_RE.test(s) ? findAgentSaid(s) : undefined;
      const said = quote ?? s.replace(TRIM_RE, '');
      // A non-answer ("एजेंट ने", "पता नहीं") is not what the agent said; ask again.
      if (!said || !hasSubstance(said) || saysDontKnow(said)) return {};
      // Her answer to "एजेंट ने क्या कहा?" is the agent's words.
      return { agentSaid: said, agentSaidQuoted: true };
    }
    case 'familyContacted': {
      if (findInClauses(s, NOBODY)) return { familyContacted: false };
      const fam = findFamily(s);
      if (fam) return { familyContacted: fam.contacted, familyEvidence: fam.evidence };
      const yn = parseYesNo(s);
      // A bare "हाँ" says someone was contacted, not who: the flow asks "किससे बात की?" next.
      if (yn === 'yes') return { familyContacted: true };
      if (yn === 'no') return { familyContacted: false };
      return {};
    }
  }
  return {};
}

/** The day and the hour are both needed; either one missing means the field is still open. */
export function datetimeOpen(dt?: ParsedDateTime): boolean {
  return !dt || dt.hour === undefined || dt.date === undefined;
}

/** Ask for exactly the part that is missing. */
export function datetimeQuestion(dt?: ParsedDateTime): string {
  if (dt?.hour !== undefined && dt.date === undefined) return 'किस दिन की बात है?';
  if (dt?.date !== undefined && dt.hour === undefined) return 'फ़ोन कितने बजे आया था?';
  return QUESTIONS.datetime;
}

/** "पता नहीं", "याद नहीं": she can't say, so stop asking for this field. */
export function saysDontKnow(text: string): boolean {
  return findInClauses(String(text ?? ''), DONT_KNOW) !== null;
}

export function missingSlots(s: Slots): RequiredSlot[] {
  const out: RequiredSlot[] = [];
  if (!s.lender) out.push('lender');
  if (datetimeOpen(s.datetime)) out.push('datetime');
  if (!s.agentSaid) out.push('agentSaid');
  if (s.familyContacted === undefined) out.push('familyContacted');
  return out;
}

// ---------- promises ----------

const CURRENCY = new Set(
  ['रुपये', 'रुपए', 'रूपये', 'रुपया', 'रुपैया', 'रु', 'rupaye', 'rupees', 'rupee', 'rupay', 'rupiya', 'rs', 'inr'].map(normalizeHi),
);
const NOT_AMOUNT = new Set(['तारीख', 'tarikh', 'tareekh', 'बजे', 'baje', 'बार', 'baar', 'दिन', 'din'].map(normalizeHi));

/** "5 तारीख तक 2,000 रुपये दे दूँगी" -> { amount: 2000, date: next 5th }. */
export function extractPromise(
  text: string,
  opts: { now: Date },
): { amount?: number; date?: string; text: string } | null {
  const s = String(text ?? '');
  const toks = tokenize(s);
  let amount: number | undefined;
  let fallback: number | undefined;
  for (let i = 0; i < toks.length && amount === undefined; i++) {
    const r = parseNumberAt(toks, i);
    if (!r) continue;
    const next = toks[r.end]?.norm ?? '';
    const before = s.slice(Math.max(0, toks[i].start - 3), toks[i].start);
    const prev = toks[i - 1]?.norm ?? '';
    if (CURRENCY.has(next) || before.includes('₹') || prev === 'rs' || prev === 'रु') amount = r.value;
    else if (fallback === undefined && r.value >= 100 && !NOT_AMOUNT.has(next)) fallback = r.value;
    i = r.end - 1;
  }
  amount ??= fallback;
  const date = parseDateTime(s, { now: opts.now, mode: 'future' })?.date;
  if (amount === undefined && date === undefined) return null;
  const out: { amount?: number; date?: string; text: string } = { text: s.trim() };
  if (amount !== undefined) out.amount = amount;
  if (date !== undefined) out.date = date;
  return out;
}

/** "आपने 5 तारीख तक 2,000 रुपये देने का वादा किया।" (the flow adds "सही है?"). */
export function formatPromiseHi(p: { amount?: number; date?: string; text?: string }): string {
  const day = p.date && /^\d{4}-\d{2}-\d{2}/.test(p.date) ? Number(p.date.slice(8, 10)) : undefined;
  const by = day ? `${day} तारीख तक ` : '';
  const amt = typeof p.amount === 'number' && Number.isFinite(p.amount) ? `${p.amount.toLocaleString('en-IN')} रुपये` : '';
  if (amt) return `आपने ${by}${amt} देने का वादा किया।`;
  if (by) return `आपने ${by}पैसे देने का वादा किया।`;
  return p.text ? `आपने यह वादा किया: ${p.text}` : 'आपने कोई वादा नहीं किया।';
}
