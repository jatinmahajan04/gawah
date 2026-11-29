// Yes / no answers from one or more recognition alternatives.
import type { Alternative } from '../types';
import { normalizeHi } from './numbers';

type Verdict = 'yes' | 'no' | 'unsure' | null;

const PUNCT = /[।॥,.!?;:'"“”‘’()[\]…\-–—]/g;

function words(s: string): string[] {
  return normalizeHi(s).replace(PUNCT, ' ').split(/\s+/).filter(Boolean);
}
const phrases = (list: string[]) => list.map(words).filter((p) => p.length > 0);

const UNSURE = phrases([
  'पता नहीं', 'पता नही', 'नहीं पता', 'मालूम नहीं', 'नहीं मालूम', 'pata nahi', 'pata nahin', 'pta nahi', 'nahi pata',
  'बाद में', 'बाद मे', 'baad mein', 'baad me', 'bad me', 'bad mein', 'शायद', 'shayad', 'सोच के', 'सोचके', 'सोच कर',
  'सोचकर', 'soch ke', 'soch kar', 'रुको', 'रुकिए', 'रुकिये', 'ruko', 'rukiye', 'maybe', 'later', 'don t know',
  'dont know', 'not sure', 'एक मिनट', 'ek minute', 'wait', 'लेकिन', 'lekin', 'मगर', 'magar', 'but',
]);
const NO = phrases([
  'नहीं', 'नही', 'ना', 'न', 'nahi', 'nahin', 'nhi', 'nai', 'na', 'no', 'nope', 'गलत', 'galat', 'wrong', 'मत', 'mat',
  'रहने दो', 'rehne do', 'rahne do', 'cancel', 'not',
]);
const YES = phrases([
  'हां', 'हा', 'हांजी', 'haan', 'han', 'haa', 'ha', 'haanji', 'yes', 'yeah', 'yep', 'ok', 'okay', 'okey', 'ओके',
  'ठीक', 'theek', 'thik', 'सही', 'sahi', 'correct', 'right', 'बिल्कुल', 'बिलकुल', 'bilkul', 'sure', 'जरूर', 'zaroor',
  'jarur', 'भेज दो', 'भेजो', 'भेज दीजिए', 'भेज दीजिये', 'भेजिए', 'bhej do', 'bhejo', 'कर दो', 'kar do',
]);
// Yes words that a following negation turns into no ("सही नहीं"); "हाँ नहीं" stays ambiguous.
const NEGATABLE = new Set(['ठीक', 'theek', 'thik', 'सही', 'sahi', 'correct', 'right'].map(normalizeHi));
// "Send it" yes words that a preceding मत / नहीं turns into no ("मत भेजो").
const ACTION_YES = new Set(['भेज', 'भेजो', 'भेजिए', 'bhej', 'bhejo', 'कर', 'kar'].map(normalizeHi));
const SOFT_YES = phrases(['जी', 'ji']); // "जी" is yes alone, but "जी नहीं" is no

/** Index of every place the phrase starts in ws. */
function find(ws: string[], p: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + p.length <= ws.length; i++) {
    if (p.every((w, k) => ws[i + k] === w)) out.push(i);
  }
  return out;
}
const hasAny = (ws: string[], list: string[][]) => list.some((p) => find(ws, p).length > 0);

function classify(text: string): Verdict {
  const ws = words(text);
  // A final "ना" is a tag for emphasis ("भेज दो ना", "हाँ ना"), not a no.
  if (ws.length > 1 && (ws[ws.length - 1] === 'ना' || ws[ws.length - 1] === 'na')) ws.pop();
  if (ws.length === 0) return null;
  if (hasAny(ws, UNSURE)) return 'unsure';
  const noAt = new Set<number>();
  NO.forEach((p) => find(ws, p).forEach((i) => noAt.add(i)));
  let yes = false;
  for (const p of YES) {
    for (const i of find(ws, p)) {
      // "सही नहीं है", "ठीक नहीं" -> the yes word is negated
      const j = i + p.length;
      const negated =
        (NEGATABLE.has(p[0]) && (noAt.has(j) || ((ws[j] === 'है' || ws[j] === 'hai') && noAt.has(j + 1)))) ||
        (ACTION_YES.has(p[0]) && noAt.has(i - 1));
      if (!negated) yes = true;
    }
  }
  const no = noAt.size > 0;
  if (yes && no) return null;
  if (no) return 'no';
  if (yes || hasAny(ws, SOFT_YES)) return 'yes';
  return null;
}

/**
 * 'yes' only if some alternative is a clear yes and none is no / uncertain; same for 'no'. Otherwise null.
 */
export function parseYesNo(input: string | string[] | Alternative[]): 'yes' | 'no' | null {
  const list: unknown[] = Array.isArray(input) ? input : [input];
  const texts = list.map((x) =>
    typeof x === 'string' ? x : x && typeof x === 'object' && 'transcript' in x ? String((x as Alternative).transcript ?? '') : '',
  );
  let yes = false;
  let no = false;
  for (const t of texts) {
    const v = classify(t);
    if (v === 'unsure') return null;
    if (v === 'yes') yes = true;
    if (v === 'no') no = true;
  }
  if (yes && !no) return 'yes';
  if (no && !yes) return 'no';
  return null;
}
