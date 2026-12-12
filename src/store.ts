// localStorage persistence (key gawah:v1) and the पूछिए question answerer.
import type { CallRecord, Complaint, PromiseRecord, RoutedRecord, StoreData } from './types';
import { brokenRules } from './rules';
import { formatDateTimeHi, ymd } from './parse/datetime';
import { normalizeHi, numberToHindiWord, tokenize } from './parse/numbers';
import { formatPromiseHi } from './parse/slots';

export const STORE_KEY = 'gawah:v1';

const empty = (): StoreData => ({ complaints: [], calls: [], promises: [], records: [] });

// Used when localStorage is missing or throws (private mode, tests), so the session still works.
let memory: string | null = null;

function storage(): Storage | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    return ls && typeof ls.getItem === 'function' ? ls : null;
  } catch {
    return null;
  }
}

function readRaw(): string | null {
  try {
    const ls = storage();
    if (ls) return ls.getItem(STORE_KEY);
  } catch {
    /* fall through */
  }
  return memory;
}

function writeRaw(v: string | null): void {
  memory = v;
  try {
    const ls = storage();
    if (!ls) return;
    if (v === null) ls.removeItem(STORE_KEY);
    else ls.setItem(STORE_KEY, v);
  } catch {
    /* quota / blocked: keep the in-memory copy */
  }
}

export function loadStore(): StoreData {
  try {
    const raw = readRaw();
    if (!raw) return empty();
    const d = JSON.parse(raw) as Partial<StoreData> | null;
    return {
      complaints: Array.isArray(d?.complaints) ? d.complaints : [],
      calls: Array.isArray(d?.calls) ? d.calls : [],
      promises: Array.isArray(d?.promises) ? d.promises : [],
      records: Array.isArray(d?.records) ? d.records : [],
      ...(typeof d?.consent === 'boolean' ? { consent: d.consent } : {}),
    };
  } catch {
    return empty();
  }
}

function save(d: StoreData): StoreData {
  try {
    writeRaw(JSON.stringify(d));
  } catch {
    /* ignore */
  }
  return d;
}

/** Insert, or replace an item with the same key. */
function upsert<T>(list: T[], item: T, key: (x: T) => string): T[] {
  const i = list.findIndex((x) => key(x) === key(item));
  if (i < 0) return [...list, item];
  const out = [...list];
  out[i] = item;
  return out;
}

export function saveComplaint(c: Complaint): StoreData {
  const d = loadStore();
  return save({ ...d, complaints: upsert(d.complaints, c, (x) => x.ref) });
}

export function saveCall(c: CallRecord): StoreData {
  const d = loadStore();
  return save({ ...d, calls: upsert(d.calls, c, (x) => x.id) });
}

export function savePromise(p: PromiseRecord): StoreData {
  const d = loadStore();
  return save({ ...d, promises: upsert(d.promises, p, (x) => x.id) });
}

export function getConsent(): boolean | undefined {
  return loadStore().consent;
}

export function setConsent(v: boolean): StoreData {
  return save({ ...loadStore(), consent: v });
}

export function saveRecord(r: RoutedRecord): StoreData {
  const d = loadStore();
  return save({ ...d, records: upsert(d.records ?? [], r, (x) => x.ref) });
}

/** GR-YYYYMMDD-NNN for a routed record, numbered per day. */
export function nextRecordRef(now: Date): string {
  const prefix = `GR-${ymd(now).replace(/-/g, '')}-`;
  let max = 0;
  for (const r of loadStore().records ?? []) {
    if (typeof r?.ref === 'string' && r.ref.startsWith(prefix)) max = Math.max(max, Number(r.ref.slice(prefix.length)) || 0);
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export function updateCall(id: string, patch: Partial<CallRecord>): StoreData {
  const d = loadStore();
  return save({ ...d, calls: d.calls.map((c) => (c.id === id ? { ...c, ...patch, id: c.id } : c)) });
}

/** Sequence number for the next complaint filed on now's date (001, 002, ...). */
export function nextSeq(now: Date): number {
  const prefix = `GW-${ymd(now).replace(/-/g, '')}-`;
  let max = 0;
  for (const c of loadStore().complaints) {
    if (typeof c?.ref === 'string' && c.ref.startsWith(prefix)) max = Math.max(max, Number(c.ref.slice(prefix.length)) || 0);
  }
  return max + 1;
}

export function clearStore(): void {
  writeRaw(null);
  memory = null;
}

// ---------- पूछिए ----------

/** "GW-20261129-001" -> "GW, 2026 11 29, 0 0 1" so TTS reads it digit by digit. */
export function speakableRef(ref: string): string {
  const m = /^(GW|GR)-(\d{4})(\d{2})(\d{2})-(\d+)$/.exec(ref ?? '');
  if (!m) return String(ref ?? '');
  return `${m[1]}, ${m[2]} ${m[3]} ${m[4]}, ${m[5].split('').join(' ')}`;
}

const stems = (list: string) => list.split('|').map(normalizeHi);
const PROMISE = stems('वादा|वादे|वायदा|वायदे|vaada|vada|waada|wada|vaade|vade|vayda|promise');
const COMPLAINT = stems('शिकायत|shikayat|shikaayat|shikayt|shikayaten|complaint|कंप्लेंट|कम्प्लेंट');
const CALL = stems('कॉल|काल|call|फ़ोन|phone|रिकॉर्ड|रिकार्ड|record');
const RECORD = stems('रिकॉर्ड|रिकार्ड|record');
const COUNT = stems('कितन|kitn|how|count|संख्या|total|टोटल|number');
const STATUS = stems('हुआ|हुई|hua|hui|कहाँ|कहां|kahan|स्थिति|status|स्टेटस|स्टेट्स|स्टेटस|पहुँच|पहुंच|pahunch|जवाब|jawab');
const LAST = stems('आखिरी|आखरी|अंतिम|पिछली|पिछला|ताजा|नई|नया|akhiri|aakhiri|akhri|aakhri|last|latest|pichli|pichhli|recent');

const latestBy = <T>(list: T[], at: (x: T) => string): T | undefined =>
  list.reduce<T | undefined>((best, x) => (!best || String(at(x) ?? '') >= String(at(best) ?? '') ? x : best), undefined);

function complaintSummary(c: Complaint): string {
  const lender = c.slots?.lender ? `${c.slots.lender} के एजेंट के ख़िलाफ़` : 'एजेंट के ख़िलाफ़';
  const when = c.slots?.datetime ? `, ${formatDateTimeHi(c.slots.datetime)} की घटना` : '';
  const n = brokenRules(c.rules ?? []).length;
  const rules = n === 0 ? 'कोई नियम टूटा नहीं दिखा' : `${numberToHindiWord(n)} ${n === 1 ? 'नियम टूटा' : 'नियम टूटे'}`;
  return `आपकी आख़िरी शिकायत ${lender} है${when}। इसमें ${rules}। नंबर: ${speakableRef(c.ref)}। स्थिति: ${c.status}।`;
}

/** "मेरी शिकायत का क्या हुआ?": where the latest complaint went and how it was verified. */
function complaintStatus(c: Complaint): string {
  const v = c.verification;
  const head = `आपकी आख़िरी शिकायत, नंबर ${speakableRef(c.ref)}`;
  if (!v) return `${head}, सहेजी गई है। इसमें कोई नियम टूटा नहीं दिखा, इसलिए भेजी नहीं गई।`;
  if (v.tier === 3) return `${head}, रोकी गई है, क्योंकि जाँच पूरी नहीं हुई। अगली कॉल गवाह से रिकॉर्ड करवाएँ।`;
  const where = v.routeHi.join(' और ');
  const fast = v.tier === 1 ? ' तेज़ प्रक्रिया में,' : '';
  return `${head},${fast} ${where} को भेजी गई है। लेंडर को आपके बारे में कुछ नहीं बताया गया। जवाब आने पर गवाह आपको बताएगा।`;
}

function callSummary(c: CallRecord): string {
  const n = brokenRules(c.rules ?? []).length;
  const rules = n === 0 ? 'कोई नियम नहीं टूटा' : `RBI के ${numberToHindiWord(n)} ${n === 1 ? 'नियम टूटा' : 'नियम टूटे'}`;
  return `आख़िरी कॉल ${c.lender || 'एजेंट'} की थी, उसमें ${rules}।`;
}

/** Answer a spoken question only from saved data. */
export function answerQuestion(text: string, data: StoreData): string {
  const d: StoreData = {
    complaints: Array.isArray(data?.complaints) ? data.complaints : [],
    calls: Array.isArray(data?.calls) ? data.calls : [],
    promises: Array.isArray(data?.promises) ? data.promises : [],
  };
  const ws = tokenize(text).map((t) => t.norm);
  const has = (list: string[]) => ws.some((w) => list.some((s) => w.startsWith(s)));

  // "…का क्या स्टेटस है?" with the topic word misheard ("गायों का", "गए तो का"): status means her complaint.
  if (has(STATUS) && !has(PROMISE) && !has(CALL) && !has(COMPLAINT) && !has(COUNT)) {
    const latest = latestBy(d.complaints, (c) => c.createdAt);
    return latest ? complaintStatus(latest) : 'अभी तक कोई शिकायत दर्ज नहीं हुई।';
  }

  if (has(PROMISE)) {
    const confirmed = d.promises.filter((p) => p?.confirmed);
    const p = latestBy(confirmed.length ? confirmed : d.promises, (x) => x.createdAt);
    return p ? formatPromiseHi(p) : 'अभी तक कोई वादा रिकॉर्ड नहीं हुआ।';
  }

  if (has(COMPLAINT)) {
    const latest = latestBy(d.complaints, (c) => c.createdAt);
    if (has(STATUS) && !has(COUNT)) return latest ? complaintStatus(latest) : 'अभी तक कोई शिकायत दर्ज नहीं हुई।';
    if (has(LAST) && !has(COUNT)) return latest ? complaintSummary(latest) : 'अभी तक कोई शिकायत दर्ज नहीं हुई।';
    const sent = d.complaints.filter((c) => c?.status === 'भेजी गई (डेमो)');
    const n = sent.length;
    if (n === 0) {
      const saved = d.complaints.length;
      return saved
        ? `अभी तक कोई शिकायत नहीं भेजी गई। ${saved === 1 ? 'एक शिकायत सहेजी गई है' : `${saved} शिकायतें सहेजी गई हैं`}।`
        : 'अभी तक कोई शिकायत नहीं भेजी गई।';
    }
    const head = n === 1 ? 'आपने एक शिकायत भेजी है।' : `आपने ${n} शिकायतें भेजी हैं।`;
    const last = latestBy(sent, (c) => c.createdAt)!;
    const lender = last.slots?.lender ? `${last.slots.lender} के ख़िलाफ़, ` : '';
    return `${head} आख़िरी शिकायत ${lender}नंबर ${speakableRef(last.ref)}।`;
  }

  // A bare "फ़ोन" ("मेरा फ़ोन नंबर क्या है") is not a question about recorded calls.
  if (has(CALL) && (has(COUNT) || has(LAST) || has(RECORD))) {
    const n = d.calls.length;
    if (n === 0) return 'अभी तक कोई कॉल रिकॉर्ड नहीं हुई।';
    const last = latestBy(d.calls, (c) => c.startedAt)!;
    if (has(LAST) && !has(COUNT)) return callSummary(last);
    const head = n === 1 ? 'आपकी एक कॉल रिकॉर्ड हुई है।' : `आपकी ${n} कॉल रिकॉर्ड हुई हैं।`;
    return `${head} ${callSummary(last)}`;
  }

  return 'यह मेरे पास नहीं है।';
}
