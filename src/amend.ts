// Changes after filing. Nothing is edited: what she adds is appended to the sealed evidence, so the
// original statement always stays with the regulator. Taking a complaint back, or softening it, soon
// after filing is a sign of pressure from the lender, so it raises an alert instead of closing the case.
import type { AmendKind, Amendment, Complaint } from './types';
import { normalizeHi } from './parse/numbers';
import { buildChain, extendChain, sealOf } from './evidence';
import { ownWords } from './language';

const norm = (s: string) => normalizeHi(s).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const phrases = (list: string) => list.split('|').map(norm);

// Asking to drop the complaint.
const WITHDRAW = phrases(
  'शिकायत वापस|वापस लेनी|वापस लेना|वापस ले लो|वापस ले लीजिए|वापस ले लीजिये|केस वापस|शिकायत हटा|शिकायत रद्द|रद्द कर|कैंसल कर|कैंसिल कर|' +
    'शिकायत नहीं करनी|नहीं करनी शिकायत|शिकायत बंद|रहने दो|रहने दीजिए|रहने दीजिये|समझौता हो|मामला सुलझ|बात सुलझ|' +
    'वापस ले सकते|वापस ले सकती|वापस ले सकता|वापस करवा|वापस करवानी|दर्ज नहीं करवाना|दर्ज नहीं करवानी|दर्ज नहीं करानी|दर्ज नहीं कराना|' +
    'नहीं करवाना चाहता|नहीं करवाना चाहती|नहीं करवानी|शिकायत नहीं चाहिए|कंप्लेंट वापस|कंप्लेंट नहीं करवा|कंप्लेंट दर्ज नहीं|कम्प्लेंट वापस|' +
    'cancel|withdraw|wapas le|shikayat wapas|complaint wapas|rehne do|rahne do',
);
// Taking back part of what she said.
const SOFTEN = phrases(
  'गलती से|गलतफहमी|गलत फहमी|मैंने गलत|मैंने झूठ|गलत बोल दिया|ज्यादा बोल दिया|बढ़ा चढ़ा|बढ़ा-चढ़ा|ठीक से बात|अच्छे से बात|प्यार से बात|' +
    'तमीज से|आराम से बात|कुछ नहीं कहा|कुछ नहीं बोला|धमकी नहीं दी|धमकी नहीं दिया|गाली नहीं दी|बदतमीजी नहीं|वो सही थे|वह सही थे|' +
    'उनकी गलती नहीं|मेरी गलती|misunderstanding|galti se|kuch nahi kaha|politely|' +
    'अब कोई दिक्कत नहीं|अब कोई परेशानी नहीं|अब कोई समस्या नहीं|कोई दिक्कत नहीं है|कोई परेशानी नहीं है|सब ठीक हो गया|no issue|koi dikkat nahi',
);

const includesAny = (text: string, list: string[]) => {
  const t = ` ${norm(text)} `;
  return list.some((p) => p && t.includes(` ${p}`));
};

/** Rule-based. Anything not clearly a withdrawal or softening is saved as an addition. */
export function classifyAmendment(text: string): AmendKind {
  if (includesAny(text, WITHDRAW)) return 'withdraw';
  if (includesAny(text, SOFTEN)) return 'soften';
  return 'add';
}

const RANK: Record<AmendKind, number> = { add: 0, soften: 1, withdraw: 2 };
/** Fail safe: a hint (from the LLM) can only make a change count as more serious, never less. */
export const atLeast = (a: AmendKind, hint?: AmendKind): AmendKind => (hint && RANK[hint] > RANK[a] ? hint : a);

export const isWeakening = (a: Amendment) => a.kind !== 'add';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Changes this soon after filing get a note on the regulator's screen even when they only add detail. */
export const SOON_DAYS = 7;

function daysBetween(fromIso: string, to: Date): number {
  const from = new Date(fromIso).getTime();
  return Number.isNaN(from) ? 0 : Math.max(0, Math.floor((to.getTime() - from) / DAY_MS));
}

const dateHi = (d: Date) => d.toLocaleDateString('hi-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const dateEn = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

const KIND_HI: Record<AmendKind, string> = { add: 'और जानकारी', soften: 'बात में बदलाव', withdraw: 'शिकायत वापस लेने का अनुरोध' };
const KIND_EN: Record<AmendKind, string> = { add: 'Further detail', soften: 'Partial change to her statement', withdraw: 'Request to withdraw' };

function letterAddendum(a: Amendment, when: Date): { hi: string; en: string } {
  const weak = isWeakening(a);
  const hi =
    `\n\nबाद में दर्ज (${dateHi(when)}, ${KIND_HI[a.kind]}): "${a.text}"` +
    (weak
      ? `\nनियामक के लिए: यह बदलाव शिकायत के ${a.daysAfter} दिन बाद आया। मेरी पहली बात भी इस पत्र में वैसी ही है। कृपया अपने नंबर से मुझसे सीधे बात करके पक्का करें कि मुझ पर कोई दबाव नहीं डाला गया।`
      : '');
  const en =
    `\n\nAdded later (${dateEn(when)}, ${KIND_EN[a.kind]}): "${a.text}"` +
    (weak
      ? `\nNote to the regulator: this change came ${a.daysAfter} day(s) after filing. My original statement above is unchanged. Please call me from your own number to confirm no one pressured me.`
      : '');
  return { hi, en };
}

/** A new complaint object with the amendment appended and sealed. The original chain items are untouched. */
export async function amendComplaint(c: Complaint, text: string, now: Date, hint?: AmendKind): Promise<Complaint> {
  const a: Amendment = {
    at: now.toISOString(),
    text: text.trim(),
    kind: atLeast(classifyAmendment(text), hint),
    daysAfter: daysBetween(c.createdAt, now),
  };
  const own = ownWords(a.text);
  const drafts = [
    { at: a.at, who: 'borrower' as const, kind: 'amendment' as const, text: a.text },
    ...(own ? [{ at: a.at, who: 'borrower' as const, kind: 'amendment' as const, text: own }] : []),
    { at: a.at, who: 'borrower' as const, kind: 'confirm' as const, text: 'हाँ' },
  ];
  const chain = c.chain?.length ? await extendChain(c.chain, drafts) : await buildChain(drafts);
  const add = letterAddendum(a, now);
  return {
    ...c,
    amendments: [...(c.amendments ?? []), a],
    chain,
    seal: sealOf(chain),
    letterHi: c.letterHi + add.hi,
    letterEn: c.letterEn + add.en,
  };
}

/** What her screens show as the status. The stored status stays; a withdrawal is a request the regulator confirms. */
export function statusLabel(c: Complaint): string {
  const last = c.amendments?.filter(isWeakening).at(-1);
  if (last?.kind === 'withdraw' && c.verification && c.verification.tier !== 3) return 'वापसी का अनुरोध (RBI पुष्टि करेगा)';
  return c.status;
}

export type Pressure = { level: 'alert' | 'note'; text: string };

const ago = (d: number) => (d === 0 ? 'the same day as filing' : `${d} day${d === 1 ? '' : 's'} after filing`);
const short = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}...` : t);

/** For the regulator: a weakening is an alert (possible pressure); any change soon after filing is a note. */
export function pressureOf(c: Complaint): Pressure | null {
  const list = c.amendments ?? [];
  const weak = list.filter(isWeakening).at(-1);
  if (weak) {
    const what = weak.kind === 'withdraw' ? 'Withdrawal requested' : 'Statement softened';
    return {
      level: 'alert',
      text: `${what} ${ago(weak.daysAfter)} ("${short(weak.text)}"). Original kept. Call the borrower from the regulator's own number to rule out pressure.`,
    };
  }
  const soon = list.find((a) => a.daysAfter <= SOON_DAYS);
  if (soon) return { level: 'note', text: `Changed ${ago(soon.daysAfter)}. Original kept.` };
  return null;
}

/** Spoken after saving. */
export function amendSavedLine(kind: AmendKind): string {
  return kind === 'add'
    ? 'जोड़ दिया। आपकी पहली बात भी वैसी ही रहेगी।'
    : 'दर्ज कर लिया। आपकी पहली बात भी RBI के पास रहेगी। RBI आपसे अपने नंबर से खुद बात करेगा, ताकि पक्का हो कि आप पर किसी का दबाव नहीं है।';
}
