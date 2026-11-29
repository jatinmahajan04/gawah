// Optional LLM slot extraction. The key is pasted by the user in settings and kept only in
// localStorage ('gawah:llmKey'). Any error / timeout -> {} so the rule-based parser stands.
import type { ParsedDateTime, Slots } from './types';
import { ymd } from './parse/datetime';

export const LLM_KEY_STORAGE = 'gawah:llmKey';
export const LLM_MODEL = 'your-model-id';
export const LLM_TIMEOUT_MS = 4000;
const ENDPOINT = 'https://llm.example/v1/messages';

export function getLlmKey(): string | null {
  try {
    const k = globalThis.localStorage?.getItem(LLM_KEY_STORAGE);
    return k && k.trim() ? k.trim() : null;
  } catch {
    return null;
  }
}

export function setLlmKey(key: string | null): void {
  try {
    if (key && key.trim()) globalThis.localStorage?.setItem(LLM_KEY_STORAGE, key.trim());
    else globalThis.localStorage?.removeItem(LLM_KEY_STORAGE);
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
  opts: { now: Date; apiKey?: string | null; timeoutMs?: number; fetchImpl?: FetchLike },
): Promise<Partial<Slots>> {
  const key = opts.apiKey === undefined ? getLlmKey() : opts.apiKey;
  if (!key || !text.trim()) return {};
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
      const res = await doFetch(ENDPOINT, {
        method: 'POST',
        signal: ctrl?.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'x-api-version': '2023-06-01',
          'x-browser-access': 'true',
        },
        body: JSON.stringify({
          model: LLM_MODEL,
          max_tokens: 300,
          messages: [{ role: 'user', content: prompt(text, opts.now) }],
        }),
      });
      if (!res.ok) return {};
      const body = (await res.json()) as { content?: { type: string; text?: string }[] };
      const out = (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
      return parseLlmSlots(out);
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
