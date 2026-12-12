// Date / time phrases in spoken Hindi, Hinglish and English.
import type { DateMode, ParsedDateTime, Period } from '../types';
import { normalizeHi, parseNumberAt, tokenize, type Token } from './numbers';

export const HI_MONTHS = [
  'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];
export const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Local calendar date as YYYY-MM-DD. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local date-time as YYYY-MM-DDTHH:mm. */
export function toLocalISO(d: Date): string {
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function wordSet(list: string): Set<string> {
  return new Set(list.split('|').map(normalizeHi));
}
function wordMap<T>(entries: [string, T][]): Map<string, T> {
  const m = new Map<string, T>();
  for (const [list, v] of entries) list.split('|').forEach((w) => m.set(normalizeHi(w), v));
  return m;
}

export type Part = 'morning' | 'noon' | 'evening' | 'night';
/** Answer to "सुबह या रात?": a part of day ("रात"), or am / pm. */
export type PeriodAnswer = Period | Part;
// Note: "सवेरा" (the demo lender's name) is deliberately not a part-of-day word; "सवेरे" is.
const PARTS = wordMap<Part>([
  ['सुबह|सुबहा|सुभा|सवेरे|प्रातः|subah|subha|subhah|morning|savere', 'morning'],
  ['दोपहर|दुपहर|dopahar|dopehar|dophar|dupahar|afternoon|noon', 'noon'],
  ['शाम|shaam|sham|evening', 'evening'],
  ['रात|रात्रि|रातको|raat|rat|night|tonight', 'night'],
]);
const RELATIVE = wordMap<'today' | 'kal' | 'parso' | 'yesterday' | 'tomorrow'>([
  ['आज|aaj|aj|today', 'today'],
  ['कल|kal|kall', 'kal'],
  ['परसों|परसो|parso|parson|parsoon|parsun|parson', 'parso'],
  ['yesterday', 'yesterday'],
  ['tomorrow', 'tomorrow'],
]);
const WEEKDAYS = wordMap<number>([
  ['रविवार|इतवार|ravivar|raviwar|itvar|itwar|sunday', 0],
  ['सोमवार|somvar|somwar|monday', 1],
  ['मंगलवार|mangalvar|mangalwar|tuesday', 2],
  ['बुधवार|budhvar|budhwar|wednesday', 3],
  ['गुरुवार|गुरूवार|बृहस्पतिवार|वीरवार|guruvar|guruwar|thursday', 4],
  ['शुक्रवार|shukravar|shukrawar|friday', 5],
  ['शनिवार|shanivar|shaniwar|saturday', 6],
]);
const MONTHS = wordMap<number>([
  ['जनवरी|january|jan', 0],
  ['फ़रवरी|फरवरी|february|feb', 1],
  ['मार्च|march', 2],
  ['अप्रैल|अप्रेल|april|apr', 3],
  ['मई|may', 4],
  ['जून|june|jun', 5],
  ['जुलाई|july|jul', 6],
  ['अगस्त|august|aug', 7],
  ['सितंबर|सितम्बर|september|sept|sep', 8],
  ['अक्टूबर|अक्तूबर|october|oct', 9],
  ['नवंबर|नवम्बर|november|nov', 10],
  ['दिसंबर|दिसम्बर|december|dec', 11],
]);
type Unit = 'day' | 'week' | 'month' | 'year';
const UNITS = wordMap<Unit>([
  ['दिन|दिनों|din|dino|dinon|day|days', 'day'],
  ['हफ्ता|हफ्ते|हफ़्ता|हफ़्ते|हप्ता|हप्ते|सप्ताह|hafta|hafte|haftey|hapta|hapte|saptah|week|weeks', 'week'],
  ['महीना|महीने|महिना|महिने|मास|mahina|mahine|mahena|month|months', 'month'],
  ['साल|बरस|saal|sal|baras|year|years', 'year'],
]);
const AGO = wordSet('पहले|पहिले|पेहले|pehle|pahle|pehele|pahile|ago|back|before|earlier');
const LATER = wordSet('बाद|baad|later|after');
const WITHIN = wordSet('में|me|mein|main|in');
const SINCE = wordSet('से|se|since');
const HAPPENED = wordSet('हो|ho|हुए|hue|huye');
const LAST = wordSet('पिछले|पिछली|पिछला|पीछे|pichle|pichhle|pichli|pichla|picchle|last|previous');
const NEXT = wordSet('अगले|अगली|अगला|aagle|agle|agli|agla|next|coming');
const TARIKH = wordSet('तारीख|तारीख़|तारिख|तारीक|tarikh|tareekh|tarik|tareek|tarikh|date');
const BAJE = wordSet('बजे|बजा|बज|baje|bje|baj|oclock|clock');
const BAJKAR = wordSet('बजकर|बजके|bajkar|bajke');
const MINUTE = wordSet('मिनट|minute|minutes|min');
const NEG = wordSet('नहीं|नही|ना|न|nahi|nahin|nhi|not|no');
// Words after a number that mean it is not a time ("रात 3 बार", "शाम 500 रुपये").
const NOT_TIME = wordSet(
  'बार|baar|bar|times|कॉल|call|calls|फ़ोन|phone|रुपये|रुपए|रुपया|rupaye|rupees|rs|लोग|लोगों|log|दिन|din|तारीख|' +
    'एजेंट|agent|agents|आदमी|aadmi|admi|बंदे|bande|लड़के|ladke|जने|हफ्ते|हफ्ता|सप्ताह|महीने|महीना|साल|week|weeks|month|months|year|years|days|day',
);

/** Day, part-of-day, month or clock words ("कल", "रात", "बजे"): never part of a lender name. */
export function isDateTimeWord(norm: string): boolean {
  return (
    [PARTS, RELATIVE, WEEKDAYS, MONTHS, UNITS].some((m) => m.has(norm)) ||
    [TARIKH, BAJE, BAJKAR, AGO, LAST, NEXT].some((w) => w.has(norm))
  );
}

function readPeriod(toks: Token[], k: number): { p: Period; end: number } | null {
  const t = toks[k]?.norm;
  if (t === 'am' || t === 'एएम') return { p: 'am', end: k + 1 };
  if (t === 'pm' || t === 'पीएम') return { p: 'pm', end: k + 1 };
  if ((t === 'a' || t === 'p') && toks[k + 1]?.norm === 'm') return { p: t === 'a' ? 'am' : 'pm', end: k + 2 };
  return null;
}

/** 12h hour (1-12) + part of day -> 24h. रात 12 = 0, रात 1-4 = early morning. */
function partTo24(part: Part, h: number): number {
  switch (part) {
    case 'morning':
      return h === 12 ? 0 : h;
    case 'noon':
      return h === 12 ? 12 : h <= 6 ? h + 12 : h;
    case 'evening':
      return h === 12 ? 12 : h + 12;
    case 'night':
      return h === 12 ? 0 : h <= 4 ? h : h + 12;
  }
}

function firstPart(toks: Token[]): { part: Part; index: number } | null {
  for (let i = 0; i < toks.length; i++) {
    const part = PARTS.get(toks[i].norm);
    if (part && !NEG.has(toks[i + 1]?.norm ?? '')) return { part, index: i };
  }
  return null;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Same day n months away, clamped to the month's last day (31 Mar - 1 month = 28/29 Feb). */
function addMonths(d: Date, n: number): Date {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last));
}
function shift(now: Date, unit: Unit, n: number): Date {
  if (unit === 'day') return addDays(now, n);
  if (unit === 'week') return addDays(now, 7 * n);
  return addMonths(now, unit === 'month' ? n : 12 * n);
}

type RelHit = { date: string; from: number; to: number; approx: boolean; ongoing: boolean };

/**
 * Relative days: "10 दिन पहले", "दो हफ्ते पहले", "10 days back", "10 दिन से" (ongoing), "10 दिन बाद" / "10 दिन में"
 * (future, for promises), "पिछले हफ्ते", "पिछले सोमवार", "अगले महीने".
 */
function findRelative(toks: Token[], used: Set<number>, now: Date, mode: DateMode): RelHit | null {
  for (let i = 0; i < toks.length; i++) {
    if (used.has(i)) continue;
    // पिछले / अगले + unit or weekday
    const last = LAST.has(toks[i].norm);
    const next = NEXT.has(toks[i].norm);
    if (last || next) {
      const sign = last ? -1 : 1;
      const w = toks[i + 1]?.norm ?? '';
      const unit = UNITS.get(w);
      if (unit) return { date: ymd(shift(now, unit, sign)), from: i, to: i + 2, approx: unit !== 'day', ongoing: false };
      const wd = WEEKDAYS.get(w);
      if (wd !== undefined) {
        const today = now.getDay();
        const off = last ? -(((today - wd + 7) % 7) || 7) : ((wd - today + 7) % 7) || 7;
        return { date: ymd(addDays(now, off)), from: i, to: i + 2, approx: false, ongoing: false };
      }
      continue;
    }
    // number + unit + direction
    const r = parseNumberAt(toks, i);
    if (!r || !Number.isFinite(r.value) || r.value <= 0 || r.value > 400) continue;
    let u = r.end;
    // "दो-तीन दिन": a second number before the unit; keep the larger.
    let n = r.value;
    const r2 = UNITS.has(toks[u]?.norm ?? '') ? null : parseNumberAt(toks, u);
    if (r2 && r2.value > n && r2.value <= 400) {
      n = r2.value;
      u = r2.end;
    }
    const unit = UNITS.get(toks[u]?.norm ?? '');
    if (!unit) continue;
    const dir = toks[u + 1]?.norm ?? '';
    const count = Math.round(n);
    const approx = unit !== 'day' || n !== count || r2 !== null;
    if (AGO.has(dir)) return { date: ymd(shift(now, unit, -count)), from: i, to: u + 2, approx, ongoing: false };
    if (SINCE.has(dir)) return { date: ymd(shift(now, unit, -count)), from: i, to: u + 2, approx, ongoing: true };
    if (LATER.has(dir) || (mode === 'future' && WITHIN.has(dir)))
      return { date: ymd(shift(now, unit, count)), from: i, to: u + 2, approx, ongoing: false };
    // "10 दिन हो गए" = 10 days ago
    if (mode === 'past' && HAPPENED.has(dir))
      return { date: ymd(shift(now, unit, -count)), from: i, to: u + 1, approx, ongoing: false };
  }
  return null;
}
const validDate = (y: number, m: number, d: number) => {
  const dt = new Date(y, m, d);
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d ? dt : null;
};

/** Day d of month m with no year: nearest past (or future) occurrence relative to today. */
function resolveDayMonth(d: number, m: number, now: Date, mode: DateMode): string | undefined {
  const today = ymd(now);
  const y = now.getFullYear();
  const candidates = mode === 'past' ? [y, y - 1, y - 2, y - 3, y - 4] : [y, y + 1, y + 2, y + 3, y + 4];
  for (const yy of candidates) {
    const dt = validDate(yy, m, d);
    if (!dt) continue;
    const s = ymd(dt);
    if (mode === 'past' ? s <= today : s >= today) return s;
  }
  return undefined;
}

/** "5 तारीख": the nearest 5th, this month if still ahead (future) / already passed (past). */
function resolveDayOfMonth(d: number, now: Date, mode: DateMode): string | undefined {
  const today = ymd(now);
  for (let i = 0; i < 14; i++) {
    const base = new Date(now.getFullYear(), now.getMonth() + (mode === 'past' ? -i : i), 1);
    const dt = validDate(base.getFullYear(), base.getMonth(), d);
    if (!dt) continue;
    const s = ymd(dt);
    if (mode === 'past' ? s <= today : s >= today) return s;
  }
  return undefined;
}

type Span = [number, number];

function joinSpans(text: string, spans: Span[]): string {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const merged: Span[] = [];
  for (const s of sorted) {
    const last = merged[merged.length - 1];
    if (last && (s[0] <= last[1] || /^[\s,]*$/.test(text.slice(last[1], s[0])))) last[1] = Math.max(last[1], s[1]);
    else merged.push([...s]);
  }
  return merged.map(([a, b]) => text.slice(a, b)).join(' ');
}

/** Find a day and/or time in the text. null when neither is present. */
export function parseDateTime(text: string, opts: { now: Date; mode: DateMode }): ParsedDateTime | null {
  const s = String(text ?? '');
  const { now, mode } = opts;
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return null;
  const toks = tokenize(s);
  const used = new Set<number>();
  const spans: Span[] = [];
  const take = (from: number, to: number) => {
    for (let k = from; k < to; k++) used.add(k);
    if (to > from) spans.push([toks[from].start, toks[to - 1].end]);
  };

  // ---- Day ----
  let date: string | undefined;

  // 28/11 or 28/11/2026 or 28-11-2026
  const dm = /([0-9०-९]{1,2})\/([0-9०-९]{1,2})(?:\/([0-9०-९]{2,4}))?|([0-9०-९]{1,2})-([0-9०-९]{1,2})-([0-9०-९]{2,4})/.exec(s);
  if (dm) {
    const n = (x?: string) => (x === undefined ? undefined : Number(normalizeHi(x)));
    const d = n(dm[1] ?? dm[4])!;
    const m = n(dm[2] ?? dm[5])! - 1;
    let y = n(dm[3] ?? dm[6]);
    if (y !== undefined && y < 100) y += 2000;
    const exact = y !== undefined ? validDate(y, m, d) : null;
    const iso = exact ? ymd(exact) : y === undefined ? resolveDayMonth(d, m, now, mode) : undefined;
    if (iso) {
      date = iso;
      const a = dm.index;
      const b = dm.index + dm[0].length;
      toks.forEach((t, k) => {
        if (t.start < b && t.end > a) used.add(k);
      });
      spans.push([a, b]);
    }
  }

  // "28 नवंबर", "5 तारीख"
  for (let i = 0; !date && i < toks.length; i++) {
    if (used.has(i)) continue;
    const r = parseNumberAt(toks, i);
    if (!r || !Number.isInteger(r.value) || r.value < 1 || r.value > 31) continue;
    const next = toks[r.end]?.norm ?? '';
    const month = MONTHS.get(next);
    if (month !== undefined) {
      const yt = toks[r.end + 1];
      const yr = yt && /^(19|20)\d\d$/.test(yt.norm) ? Number(yt.norm) : undefined;
      const iso = yr !== undefined ? validDate(yr, month, r.value) : null;
      date = iso ? ymd(iso) : resolveDayMonth(r.value, month, now, mode);
      if (date) take(i, r.end + (iso ? 2 : 1));
    } else if (TARIKH.has(next)) {
      date = resolveDayOfMonth(r.value, now, mode);
      if (date) take(i, r.end + 1);
    }
  }

  // "10 दिन पहले", "पिछले हफ्ते", "10 days back"
  let rel: RelHit | null = null;
  if (!date) {
    rel = findRelative(toks, used, now, mode);
    if (rel) {
      date = rel.date;
      take(rel.from, rel.to);
    }
  }

  // आज / कल / परसों / weekday
  for (let i = 0; !date && i < toks.length; i++) {
    const rel = RELATIVE.get(toks[i].norm);
    const sign = mode === 'past' ? -1 : 1;
    if (rel) {
      const off = { today: 0, kal: sign, parso: 2 * sign, yesterday: -1, tomorrow: 1 }[rel];
      date = ymd(addDays(now, off));
      take(i, i + 1);
      break;
    }
    const wd = WEEKDAYS.get(toks[i].norm);
    if (wd !== undefined) {
      const today = now.getDay();
      const off = mode === 'past' ? -(((today - wd + 7) % 7) || 7) : ((wd - today + 7) % 7) || 7;
      date = ymd(addDays(now, off));
      take(i, i + 1);
    }
  }

  // ---- Time ----
  const part = firstPart(toks);
  let hour: number | undefined;
  let minute: number | undefined;
  let period: Period | undefined;

  for (let i = 0; hour === undefined && i < toks.length; i++) {
    if (used.has(i)) continue;
    const clock = /^(\d{1,2})[:.](\d{2})$/.exec(toks[i].norm);
    let h: number | undefined;
    let m = 0;
    let end = i;
    if (clock && Number(clock[1]) <= 23 && Number(clock[2]) <= 59) {
      h = Number(clock[1]);
      m = Number(clock[2]);
      end = i + 1;
      if (BAJE.has(toks[end]?.norm ?? '')) end++;
    } else {
      const r = parseNumberAt(toks, i);
      if (!r || r.value < 0 || r.value >= 24) continue;
      const next = toks[r.end]?.norm ?? '';
      const afterPart = part !== null && part.index === i - 1;
      const hasPrefix = /^(साढे|सवा|पौने|sadhe|saadhe|sava|sawa|paune)$/.test(toks[i].norm);
      // "9 बज के 15 मिनट" is "9 बजकर 15 मिनट" split in two words.
      const splitBajkar =
        BAJE.has(next) && /^(के|कर|ke|kar)$/.test(toks[r.end + 1]?.norm ?? '') && parseNumberAt(toks, r.end + 2) !== null;
      if (BAJE.has(next) && !splitBajkar) {
        end = r.end + 1;
      } else if (BAJKAR.has(next) || splitBajkar) {
        end = r.end + (splitBajkar ? 2 : 1);
        const mr = parseNumberAt(toks, end);
        if (mr && Number.isInteger(mr.value) && mr.value < 60) {
          m = mr.value;
          end = mr.end;
          if (MINUTE.has(toks[end]?.norm ?? '')) end++;
        }
      } else if (readPeriod(toks, r.end)) {
        end = r.end;
      } else if ((afterPart || hasPrefix) && r.value <= 12 && !NOT_TIME.has(next)) {
        end = r.end;
      } else {
        continue;
      }
      h = Math.floor(r.value);
      m = m || Math.round((r.value - h) * 60);
    }
    const p = readPeriod(toks, end);
    if (p) {
      period = p.p;
      end = p.end;
    }
    hour = h;
    minute = m;
    take(i, end);
  }

  let ampmKnown = false;
  if (hour !== undefined) {
    if (period && hour >= 1 && hour <= 12) {
      hour = period === 'am' ? hour % 12 : hour === 12 ? 12 : hour + 12;
      ampmKnown = true;
    } else if (hour === 0 || hour >= 13) {
      ampmKnown = true;
    } else if (part) {
      hour = partTo24(part.part, hour);
      ampmKnown = true;
    }
  }
  if (part && (hour !== undefined || date !== undefined)) take(part.index, part.index + 1);

  if (date === undefined && hour === undefined) return null;
  const out: ParsedDateTime = { ampmKnown, text: joinSpans(s, spans) };
  if (date !== undefined) out.date = date;
  if (rel) {
    out.rel = s.slice(toks[rel.from].start, toks[rel.to - 1].end);
    if (rel.approx) out.approx = true;
    if (rel.ongoing) out.ongoing = true;
  }
  if (hour !== undefined) {
    out.hour = hour;
    out.minute = minute ?? 0;
  }
  return out;
}

/** Answer to "सुबह या रात?". A part-of-day word is kept as is, so "रात" + 2 बजे is 2 am, as when said inline. */
export function parsePeriodAnswer(text: string): PeriodAnswer | null {
  const toks = tokenize(text);
  for (let i = 0; i < toks.length; i++) {
    if (NEG.has(toks[i + 1]?.norm ?? '')) continue;
    const part = PARTS.get(toks[i].norm);
    if (part) return part;
    const p = readPeriod(toks, i);
    if (p) return p.p;
  }
  return null;
}

/** Turn a raw 1-12 hour into 24h using the answered period (a part of day resolves as when said inline). */
export function applyPeriod(dt: ParsedDateTime, p: PeriodAnswer): ParsedDateTime {
  if (dt.hour === undefined || dt.ampmKnown) return { ...dt };
  const h = dt.hour;
  const hour =
    p === 'am' ? h % 12 : p === 'pm' ? (h === 12 ? 12 : h < 12 ? h + 12 : h) : h >= 1 && h <= 12 ? partTo24(p, h) : h;
  return { ...dt, hour, ampmKnown: true };
}

/** b fills in / overrides parts of a. A part of day said earlier ("कल रात") resolves a later raw hour. */
export function mergeDateTime(a?: ParsedDateTime, b?: ParsedDateTime): ParsedDateTime | undefined {
  if (!a) return b ? { ...b } : undefined;
  if (!b) return { ...a };
  const out: ParsedDateTime = { ...a, text: [a.text, b.text].filter(Boolean).join(' ') };
  if (b.date !== undefined) {
    out.date = b.date;
    delete out.approx;
    delete out.ongoing;
    delete out.rel;
    if (b.approx) out.approx = true;
    if (b.ongoing) out.ongoing = true;
    if (b.rel) out.rel = b.rel;
  }
  if (b.hour !== undefined) {
    out.hour = b.hour;
    out.minute = b.minute;
    out.ampmKnown = b.ampmKnown;
  }
  if (out.hour !== undefined && !out.ampmKnown) {
    const other = b.hour !== undefined ? a : b;
    const part = firstPart(tokenize(other.text));
    if (part) {
      out.hour = partTo24(part.part, out.hour);
      out.ampmKnown = true;
    }
  }
  if (out.hour === undefined) {
    delete out.minute;
    out.ampmKnown = false;
  }
  return out;
}

/** Part-of-day word for a 24h hour. */
export function partOfDayHi(hour: number): string {
  if (hour >= 4 && hour < 12) return 'सुबह';
  if (hour >= 12 && hour < 16) return 'दोपहर';
  if (hour >= 16 && hour < 20) return 'शाम';
  return 'रात';
}

/**
 * "28 नवंबर रात 10 बजे", "10 बजे" (period unknown). A relative day keeps her words and the worked-out date:
 * "10 दिन पहले, यानी 2 दिसंबर", "पिछले हफ्ते, लगभग 5 दिसंबर", "10 दिन से, यानी 2 दिसंबर से".
 */
export function formatDateTimeHi(dt: ParsedDateTime): string {
  const parts: string[] = [];
  if (dt.date && /^\d{4}-\d{2}-\d{2}$/.test(dt.date)) {
    const day = `${Number(dt.date.slice(8, 10))} ${HI_MONTHS[Number(dt.date.slice(5, 7)) - 1] ?? ''}`.trim();
    const dayText = `${dt.approx ? 'लगभग ' : ''}${day}${dt.ongoing ? ' से' : ''}`;
    parts.push(dt.rel ? `${dt.rel}, ${dt.approx ? '' : 'यानी '}${dayText}` : dayText);
  }
  if (dt.hour !== undefined) {
    const mm = dt.minute ? `:${pad(dt.minute)}` : '';
    if (dt.ampmKnown) parts.push(`${partOfDayHi(dt.hour)} ${dt.hour % 12 || 12}${mm} बजे`);
    else parts.push(`${dt.hour}${mm} बजे`);
  }
  return parts.join(' ');
}

/** "28 November 2026, 10:00 pm" style, for the English letter. */
export function formatDateTimeEn(dt: ParsedDateTime): string {
  const parts: string[] = [];
  if (dt.date && /^\d{4}-\d{2}-\d{2}$/.test(dt.date)) {
    const day = `${Number(dt.date.slice(8, 10))} ${EN_MONTHS[Number(dt.date.slice(5, 7)) - 1] ?? ''} ${dt.date.slice(0, 4)}`;
    parts.push(`${dt.ongoing ? 'since ' : dt.approx ? 'about ' : ''}${day}${dt.ongoing ? ' (ongoing)' : ''}`);
  }
  if (dt.hour !== undefined) {
    const mm = pad(dt.minute ?? 0);
    if (dt.ampmKnown) parts.push(`${dt.hour % 12 || 12}:${mm} ${dt.hour < 12 ? 'am' : 'pm'}`);
    else parts.push(`${dt.hour}:${mm} (am/pm not stated)`);
  }
  return parts.join(', ');
}
