// Number parsing for spoken Hindi / Hinglish / English, plus the shared text normaliser and tokenizer.

/** brk: punctuation (not just spaces) separates this token from the previous one. */
export type Token = { raw: string; norm: string; start: number; end: number; brk: boolean };

/**
 * Canonical form for matching: NFC, nukta removed (ज़ -> ज, फ़ -> फ, ड़ -> ड), chandrabindu -> anusvara
 * (हाँ -> हां), zero-width joiners removed, Devanagari digits -> ASCII, lower case.
 * Not length preserving, so match on tokens / clauses and quote from the original text.
 */
export function normalizeHi(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[़​‌‍]/g, '')
    .normalize('NFC')
    .replace(/ँ/g, 'ं')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .toLowerCase();
}

const TOKEN_RE = /[0-9०-९]+(?:,[0-9०-९]{2,3})*(?:[.:][0-9०-९]+)?|[\p{L}\p{M}]+/gu;

/** Words and digit groups ("2,000", "9:15") with their positions in the original text. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  const s = String(text ?? '');
  let prevEnd = 0;
  for (const m of s.matchAll(TOKEN_RE)) {
    const start = m.index ?? 0;
    const brk = /\S/.test(s.slice(prevEnd, start));
    out.push({ raw: m[0], norm: normalizeHi(m[0]), start, end: start + m[0].length, brk });
    prevEnd = start + m[0].length;
  }
  return out;
}

// Index = value. First spelling is the canonical one used by numberToHindiWord.
const HI_0_99 = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच|पांच|पाच', 'छह|छः|छै|छे', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह|ग्यारा', 'बारह', 'तेरह', 'चौदह|चौदा', 'पंद्रह|पन्द्रह|पंद्रा', 'सोलह|सोला', 'सत्रह|सतरह|सत्रा', 'अठारह|अट्ठारह|अठारा', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस|अठाईस', 'उनतीस|उन्तीस',
  'तीस', 'इकतीस|इकत्तीस', 'बत्तीस', 'तैंतीस|तेंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस|उन्तालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस|तेंतालीस', 'चवालीस|चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरेपन|तिरपन', 'चौवन|चव्वन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ|सरसठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी|उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पंचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

const ROMAN: Record<string, number> = {
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, paach: 5, chhe: 6, chhah: 6, che: 6,
  saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, gyara: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15,
  pandra: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, pachees: 25, pachchis: 25, tees: 30,
  chalis: 40, chaalis: 40, pachas: 50, pachaas: 50, sattar: 70, assi: 80, nabbe: 90,
};

const EN_UNITS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const WORDS = new Map<string, number>();
HI_0_99.forEach((spellings, n) => spellings.split('|').forEach((w) => WORDS.set(normalizeHi(w), n)));
Object.entries(ROMAN).forEach(([w, n]) => WORDS.set(w, n));
EN_UNITS.forEach((w, n) => WORDS.set(w, n));
Object.entries(EN_TENS).forEach(([w, n]) => WORDS.set(w, n));

const MULT = new Map<string, number>();
for (const [ws, n] of [
  ['सौ|sau|so|hundred', 100],
  ['हज़ार|हजार|hazar|hazaar|hajar|hajaar|thousand', 1000],
  ['लाख|lakh|lac|lakhs', 100000],
  ['करोड़|crore|karod|karor', 10000000],
] as const) {
  ws.split('|').forEach((w) => MULT.set(normalizeHi(w), n));
}
MULT.delete('so'); // "so" is too common in English; keep "sau"

/** Prefix operators: साढ़े N = N + 0.5, सवा N = N + 0.25, पौने N = N - 0.25. */
const PREFIX = new Map<string, number>();
'साढ़े|साढे|sadhe|saadhe|sade|saade'.split('|').forEach((w) => PREFIX.set(normalizeHi(w), 0.5));
'सवा|sava|sawa'.split('|').forEach((w) => PREFIX.set(normalizeHi(w), 0.25));
'पौने|paune|pone|pauney'.split('|').forEach((w) => PREFIX.set(normalizeHi(w), -0.25));

/** Stand-alone fractions: डेढ़ = 1.5, ढाई = 2.5. */
const FRACTION = new Map<string, number>();
'डेढ़|डेढ|dedh|derh|dedd'.split('|').forEach((w) => FRACTION.set(normalizeHi(w), 1.5));
'ढाई|अढ़ाई|dhai|dhaai|adhai'.split('|').forEach((w) => FRACTION.set(normalizeHi(w), 2.5));

export function isMultiplierWord(norm: string): boolean {
  return MULT.has(norm);
}

function readUnit(toks: Token[], k: number): { value: number; end: number } | null {
  const t = toks[k]?.norm;
  if (t === undefined) return null;
  if (/^\d/.test(t)) {
    if (t.includes(':')) return null; // clock time, not a plain number
    const v = Number(t.replace(/,/g, ''));
    return Number.isFinite(v) ? { value: v, end: k + 1 } : null;
  }
  const f = FRACTION.get(t);
  if (f !== undefined) return { value: f, end: k + 1 };
  const w = WORDS.get(t);
  if (w === undefined) return null;
  if (EN_TENS[t] !== undefined) {
    const u = EN_UNITS.indexOf(toks[k + 1]?.norm ?? '');
    if (u >= 1 && u <= 9) return { value: w + u, end: k + 2 };
  }
  return { value: w, end: k + 1 };
}

/** One group like "साढ़े तीन सौ" or "two thousand": value, its multiplier and where it ends. */
function readGroup(toks: Token[], j: number): { value: number; mult: number; end: number } | null {
  let k = j;
  const pre = PREFIX.get(toks[k]?.norm ?? '');
  if (pre !== undefined) k++;
  let value: number;
  const unit = readUnit(toks, k);
  if (unit) {
    value = unit.value + (pre ?? 0);
    k = unit.end;
  } else if (MULT.has(toks[k]?.norm ?? '')) {
    value = 1 + (pre ?? 0); // "सवा सौ" = 125, "hazaar" = 1000
  } else {
    return null;
  }
  let mult = 1;
  while (k < toks.length && MULT.has(toks[k].norm)) {
    mult *= MULT.get(toks[k].norm)!;
    k++;
  }
  return { value: value * mult, mult, end: k };
}

/** Parse a number phrase starting exactly at token i. `end` is the index after its last token. */
export function parseNumberAt(toks: Token[], i: number): { value: number; end: number } | null {
  let total = 0;
  let j = i;
  let lastMult = 0;
  let found = false;
  while (j < toks.length) {
    let k = j;
    if (found && toks[k]?.norm === 'and') k++;
    if (found && toks[k]?.brk) break; // "डेढ़ हज़ार, ढाई सौ" are two numbers
    const g = readGroup(toks, k);
    if (!g) break;
    // Groups must descend ("दो हज़ार पाँच सौ"); a group without multiplier ends the number.
    if (found && (lastMult === 1 || g.mult >= lastMult || g.value >= lastMult)) break;
    total += g.value;
    j = g.end;
    lastMult = g.mult;
    found = true;
  }
  return found ? { value: Math.round(total * 100) / 100, end: j } : null;
}

/** All numbers in order, with the original text and its index. */
export function extractNumbers(text: string): { value: number; text: string; index: number }[] {
  const s = String(text ?? '');
  const toks = tokenize(s);
  const out: { value: number; text: string; index: number }[] = [];
  let i = 0;
  while (i < toks.length) {
    const r = parseNumberAt(toks, i);
    if (r) {
      out.push({ value: r.value, text: s.slice(toks[i].start, toks[r.end - 1].end), index: toks[i].start });
      i = r.end;
    } else {
      i++;
    }
  }
  return out;
}

/** The first number in the text, or null. */
export function parseNumber(text: string): number | null {
  return extractNumbers(text)[0]?.value ?? null;
}

/** Hindi word for 0..99 (एक, दो, तीन ...); other values as digits. */
export function numberToHindiWord(n: number): string {
  if (Number.isInteger(n) && n >= 0 && n < HI_0_99.length) return HI_0_99[n].split('|')[0];
  return String(n);
}
