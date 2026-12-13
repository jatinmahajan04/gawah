// Optional LLM slot extraction through any OpenAI-compatible chat completions endpoint. The URL,
// model and key are pasted by the user in settings and kept only in localStorage.
// Any error / timeout -> {} so the rule-based parser stands.
import type { ParsedDateTime, Slots } from './types';
import { ymd } from './parse/datetime';
import { getSarvamKey, SARVAM_CHAT_MODEL, SARVAM_CHAT_URL } from './sarvam';

export const LLM_STORAGE = { key: 'gawah:llmKey', url: 'gawah:llmUrl', model: 'gawah:llmModel' } as const;
export const LLM_TIMEOUT_MS = 4000;

export type LlmConfig = { key: string; url: string; model: string };
type LlmField = keyof typeof LLM_STORAGE;

function read(field: LlmField): string {
  try {
    return globalThis.localStorage?.getItem(LLM_STORAGE[field])?.trim() ?? '';
  } catch {
    return '';
  }
}

/** The saved config, or null unless key, URL and model are all set. */
export function getLlmConfig(): LlmConfig | null {
  const c = { key: read('key'), url: read('url'), model: read('model') };
  if (c.key && /^https:\/\//.test(c.url) && c.model) return c;
  // No custom service: the Sarvam key, if saved, also serves the fallbacks with Sarvam's own model.
  const sarvam = getSarvamKey();
  return sarvam ? { key: sarvam, url: SARVAM_CHAT_URL, model: SARVAM_CHAT_MODEL } : null;
}

export function getLlmField(field: LlmField): string {
  return read(field);
}

/** Save the given fields; null clears all three. */
export function setLlmConfig(c: Partial<LlmConfig> | null): void {
  try {
    for (const field of Object.keys(LLM_STORAGE) as LlmField[]) {
      const v = c?.[field]?.trim();
      if (v) globalThis.localStorage?.setItem(LLM_STORAGE[field], v);
      else globalThis.localStorage?.removeItem(LLM_STORAGE[field]);
    }
  } catch {
    /* storage blocked: the app works without it */
  }
}

function prompt(text: string, now: Date): string {
  return [
    `Today is ${ymd(now)}. A microfinance borrower in India described, in Hindi, a call from a loan recovery agent.`,
    'Extract these fields as a single JSON object and output ONLY the JSON (omit a field you cannot find):',
    '{"lender": string (company name as she said it, in Devanagari),',
    ' "date": "YYYY-MM-DD" (कल = yesterday, परसों = 2 days ago),',
    ' "hour": 0-23 (24h; only if she said सुबह/दोपहर/शाम/रात or am/pm, else give 1-12 and set ampmKnown false),',
    ' "minute": 0-59, "ampmKnown": boolean,',
    ' "agentSaid": string (what the agent said, her words),',
    ' "familyContacted": boolean (agent contacted or threatened to tell family / neighbours),',
    ' "familyEvidence": string, "callCount": number}',
    '',
    `Her words: """${text.slice(0, 1500)}"""`,
  ].join('\n');
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : undefined);
const int = (v: unknown, lo: number, hi: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;

/** Validate the model's JSON into Slots; anything malformed is dropped. */
export function parseLlmSlots(raw: string): Partial<Slots> {
  const m = /\{[\s\S]*\}/.exec(raw);
  if (!m) return {};
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(m[0]) as Record<string, unknown>;
  } catch {
    return {};
  }
  if (!o || typeof o !== 'object') return {};
  const out: Partial<Slots> = {};
  const lender = str(o.lender);
  if (lender) out.lender = lender;
  const date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : undefined;
  const hour = int(o.hour, 0, 23);
  if (date || hour !== undefined) {
    const ampmKnown = hour !== undefined && (o.ampmKnown === true || hour === 0 || hour > 12);
    const dt: ParsedDateTime = { ampmKnown, text: '' };
    if (date) dt.date = date;
    if (hour !== undefined) {
      dt.hour = hour;
      dt.minute = int(o.minute, 0, 59) ?? 0;
    }
    out.datetime = dt;
  }
  const said = str(o.agentSaid);
  if (said) out.agentSaid = said;
  if (typeof o.familyContacted === 'boolean') {
    out.familyContacted = o.familyContacted;
    const ev = str(o.familyEvidence);
    if (ev) out.familyEvidence = ev;
  }
  const count = int(o.callCount, 1, 99);
  if (count !== undefined) out.callCount = count;
  return out;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type LlmOpts = { now: Date; config?: LlmConfig | null; timeoutMs?: number; fetchImpl?: FetchLike };

/** One chat call. Returns the model's text, or null on no key, error or timeout. Never throws. */
async function chat(content: string, opts: LlmOpts, maxTokens = 300): Promise<string | null> {
  const cfg = opts.config === undefined ? getLlmConfig() : opts.config;
  if (!cfg) return null;
  const doFetch: FetchLike | undefined = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
  if (!doFetch) return null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      ctrl?.abort();
      resolve(null);
    }, opts.timeoutMs ?? LLM_TIMEOUT_MS);
  });
  const call = (async (): Promise<string | null> => {
    try {
      const res = await doFetch(cfg.url, {
        method: 'POST',
        signal: ctrl?.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, messages: [{ role: 'user', content }] }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return body.choices?.[0]?.message?.content ?? null;
    } catch {
      return null;
    }
  })();
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function jsonIn(raw: string | null): Record<string, unknown> | null {
  const m = raw ? /\{[\s\S]*\}/.exec(raw) : null;
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]) as unknown;
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Fallback 2 (gaps after her story) and per-field help: slots from her words. {} on any problem. */
export async function extractSlotsLLM(text: string, opts: LlmOpts): Promise<Partial<Slots>> {
  if (!text.trim()) return {};
  const raw = await chat(prompt(text, opts.now), opts);
  return raw ? parseLlmSlots(raw) : {};
}

// ---------- fallback 1: what does she want? ----------

export type Intent = 'new' | 'update' | 'withdraw' | 'question' | 'other';
export type IntentResult = { intent: Intent; ref?: string };
export type ComplaintBrief = { ref: string; lender: string; date: string };

function intentPrompt(text: string, list: ComplaintBrief[]): string {
  return [
    'A borrower in India is talking to Gawah, a voice app for complaints about loan recovery agents. Speech recognition may misspell names.',
    'Her complaints already filed:',
    ...list.map((c) => `- ${c.ref}: company "${c.lender || 'not stated'}", filed ${c.date}`),
    '',
    'Decide what she wants and output ONLY JSON: {"intent": "new" | "update" | "withdraw" | "question" | "other", "ref": "<ref from the list, if about one>"}',
    '- new: a new incident to complain about',
    '- update: adds to or changes a filed complaint (including "no problem now", "they were polite")',
    '- withdraw: wants a filed complaint dropped or taken back',
    '- question: asks about her complaints or promises',
    '',
    `Her words: """${text.slice(0, 1000)}"""`,
  ].join('\n');
}

/** Only when the rules cannot tell. The ref must be one of hers; anything else is dropped. */
export async function classifyIntentLLM(text: string, list: ComplaintBrief[], opts: LlmOpts): Promise<IntentResult | null> {
  if (!text.trim()) return null;
  const o = jsonIn(await chat(intentPrompt(text, list), opts, 80));
  const intent = o?.intent;
  if (intent !== 'new' && intent !== 'update' && intent !== 'withdraw' && intent !== 'question' && intent !== 'other') return null;
  const ref = typeof o?.ref === 'string' && list.some((c) => c.ref === o.ref) ? o.ref : undefined;
  if ((intent === 'update' || intent === 'withdraw') && !ref) return list.length === 1 ? { intent, ref: list[0].ref } : null;
  return ref ? { intent, ref } : { intent };
}

// ---------- fallback 3: her correction at the read-back ----------

function correctionPrompt(story: string, draft: Partial<Slots>, correction: string, now: Date): string {
  const d = draft.datetime;
  return [
    `Today is ${ymd(now)}. A borrower in India told Gawah about a call from a loan recovery agent. Gawah read back a draft and she corrected it.`,
    `Her story: """${story.slice(0, 1500)}"""`,
    `Draft: lender="${draft.lender ?? ''}", date="${d?.date ?? ''}", hour=${d?.hour ?? 'null'}, agentSaid="${draft.agentSaid ?? ''}", familyContacted=${draft.familyContacted ?? 'null'}`,
    `Her correction: """${correction.slice(0, 600)}"""`,
    '',
    'Output ONLY JSON with just the fields her correction changes or adds (same field names as below; omit the rest):',
    '{"lender": string, "date": "YYYY-MM-DD", "hour": 0-23, "minute": 0-59, "ampmKnown": boolean, "agentSaid": string (her words), "familyContacted": boolean, "familyEvidence": string}',
  ].join('\n');
}

/** The fields her correction changes. {} when nothing could be read. */
export async function correctDraftLLM(story: string, draft: Partial<Slots>, correction: string, opts: LlmOpts): Promise<Partial<Slots>> {
  if (!correction.trim()) return {};
  const raw = await chat(correctionPrompt(story, draft, correction, opts.now), opts);
  return raw ? parseLlmSlots(raw) : {};
}

// ---------- fallback 4: is this a threat? (only when the phrase rules are not sure) ----------

export type ThreatOpinion = { threat: 'yes' | 'no' | 'unsure'; quote?: string };

function threatPrompt(text: string): string {
  return [
    'A borrower in India described, in Hindi or Hinglish, what a loan recovery agent did.',
    'Did the AGENT threaten, abuse, intimidate or publicly humiliate the borrower or their family, directly or by implication?',
    'Not a threat: the borrower going to the police, a polite visit or reminder, or the borrower saying no threat was made.',
    'Output ONLY JSON: {"threat": "yes" | "no" | "unsure", "quote": "<the exact words from the text that show it>"}',
    '',
    `Text: """${text.slice(0, 1500)}"""`,
  ].join('\n');
}

/** null on no key, error, timeout or an unreadable answer. */
export async function judgeThreatLLM(text: string, opts: LlmOpts): Promise<ThreatOpinion | null> {
  if (!text.trim()) return null;
  const o = jsonIn(await chat(threatPrompt(text), opts, 120));
  const threat = o?.threat;
  if (threat !== 'yes' && threat !== 'no' && threat !== 'unsure') return null;
  const quote = str(o?.quote);
  return quote ? { threat, quote } : { threat };
}
