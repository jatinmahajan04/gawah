// Optional LLM slot extraction through any OpenAI-compatible chat completions endpoint. The URL,
// model and key are pasted by the user in settings and kept only in localStorage.
// Any error / timeout -> {} so the rule-based parser stands.
import type { ParsedDateTime, Slots } from './types';
import { ymd } from './parse/datetime';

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
  return c.key && /^https:\/\//.test(c.url) && c.model ? c : null;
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

/** Ask the LLM for slots. Never throws; {} on no key, error, bad JSON or after the timeout. */
export async function extractSlotsLLM(
  text: string,
  opts: { now: Date; config?: LlmConfig | null; timeoutMs?: number; fetchImpl?: FetchLike },
): Promise<Partial<Slots>> {
  const cfg = opts.config === undefined ? getLlmConfig() : opts.config;
  if (!cfg || !text.trim()) return {};
  const doFetch: FetchLike | undefined = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
  if (!doFetch) return {};
  const ctrl = typeof AbortController === 'function' ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Partial<Slots>>((resolve) => {
    timer = setTimeout(() => {
      ctrl?.abort();
      resolve({});
    }, opts.timeoutMs ?? LLM_TIMEOUT_MS);
  });
  const call = (async (): Promise<Partial<Slots>> => {
    try {
      const res = await doFetch(cfg.url, {
        method: 'POST',
        signal: ctrl?.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 300,
          messages: [{ role: 'user', content: prompt(text, opts.now) }],
        }),
      });
      if (!res.ok) return {};
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return parseLlmSlots(body.choices?.[0]?.message?.content ?? '');
    } catch {
      return {};
    }
  })();
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
