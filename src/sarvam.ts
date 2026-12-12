// Sarvam (Indian-language speech and models), used only when a Sarvam key is saved on this device.
// Speech to text: Saaras v4. Text to speech: Bulbul v4 Flash. The key is pasted in settings, kept in
// localStorage and never committed. Every call is time-limited and returns null on any problem, so the
// browser's own speech recognition and voice always remain the fallback.

export const SARVAM_KEY_STORAGE = 'gawah:sarvamKey';
export const SARVAM_STT_URL = 'https://api.sarvam.ai/speech-to-text';
export const SARVAM_TTS_URL = 'https://api.sarvam.ai/text-to-speech';
export const SARVAM_CHAT_URL = 'https://api.sarvam.ai/v2/chat/completions';
export const SARVAM_CHAT_MODEL = 'sarvam-105b-conversations';
export const SARVAM_TIMEOUT_MS = 6000;
/** The REST speech-to-text API takes clips under 30 seconds. */
export const SARVAM_MAX_AUDIO_MS = 29_000;
const TTS_MAX_CHARS = 2500;

export const SARVAM_VOICES: Record<string, { gawah: string; lender: string }> = {
  'hi-IN': { gawah: 'sanchita_hi_assistant', lender: 'shubh_hi_recovery' },
  'mr-IN': { gawah: 'ishita_mr_conversational', lender: 'nilesh_mr_conversation' },
  'kn-IN': { gawah: 'chaitra_kn_conversation', lender: 'chetan_kn_conversation' },
};
export const SARVAM_TRANSLATE_URL = 'https://api.sarvam.ai/translate';

export function getSarvamKey(): string {
  try {
    return globalThis.localStorage?.getItem(SARVAM_KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

/** A pasted key often carries quotes, spaces, invisible characters or a "Bearer " / "name=" prefix. */
export const cleanKey = (raw: string) =>
  raw
    .replace(/^\s*(?:Bearer\s+|[A-Za-z_-]*(?:api|key|KEY|API)[A-Za-z_-]*\s*[=:]\s*)/, '')
    .replace(/[\s"'`\u200B-\u200D\uFEFF]/g, '');

/** Enough to recognise the saved key without showing it. */
export const maskedKey = (key: string) => (key ? `${key.slice(0, 3)}…${key.slice(-3)}, ${key.length} characters` : '');

export function setSarvamKey(key: string): void {
  try {
    const v = cleanKey(key);
    if (v) globalThis.localStorage?.setItem(SARVAM_KEY_STORAGE, v);
    else globalThis.localStorage?.removeItem(SARVAM_KEY_STORAGE);
  } catch {
    /* storage blocked: the app works without it */
  }
}

/** Why the last Sarvam call failed ("403 invalid_api_key_error: …"), for the settings screen; '' after a success. */
let lastError = '';
export const sarvamError = () => lastError;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type SarvamOpts = { key?: string; fetchImpl?: Fetch; timeoutMs?: number; lang?: string };

/** POST with a time limit. Null on no key, a bad status, a network error or a timeout. */
async function post(url: string, body: BodyInit, headers: Record<string, string>, opts: SarvamOpts): Promise<unknown> {
  const key = opts.key ?? getSarvamKey();
  if (!key) return null;
  const doFetch: Fetch = opts.fetchImpl ?? ((u, i) => fetch(u, i));
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      ctrl.abort();
      lastError = 'Sarvam did not answer in time';
      resolve(null);
    }, opts.timeoutMs ?? SARVAM_TIMEOUT_MS);
  });
  const call = (async () => {
    try {
      const res = await doFetch(url, { method: 'POST', body, signal: ctrl.signal, headers: { ...headers, 'api-subscription-key': key } });
      if (res.ok) {
        lastError = '';
        return (await res.json()) as unknown;
      }
      const e = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      lastError = `${res.status} ${e?.error?.code ?? ''}: ${e?.error?.message ?? res.statusText}`.slice(0, 300);
      return null;
    } catch (e) {
      lastError ||= `Could not reach Sarvam (${String(e).slice(0, 120)})`;
      return null;
    }
  })();
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Hindi speech to text. `keyterms` are names to listen for (her lender's), up to 50 of 64 characters. */
export async function transcribe(audio: Blob, keyterms: string[] = [], opts: SarvamOpts = {}): Promise<string | null> {
  if (!audio.size) return null;
  const form = new FormData();
  form.append('file', audio, audio.type.includes('mp4') ? 'speech.mp4' : 'speech.webm');
  form.append('model', 'saaras:v4');
  form.append('mode', 'transcribe');
  form.append('language_code', opts.lang ?? 'hi-IN');
  const terms = [...new Set(keyterms.map((t) => t.trim().slice(0, 64)).filter(Boolean))].slice(0, 50);
  if (terms.length) form.append('keyterms', JSON.stringify(terms));
  const out = (await post(SARVAM_STT_URL, form, {}, opts)) as { transcript?: unknown } | null;
  return typeof out?.transcript === 'string' && out.transcript.trim() ? out.transcript.trim() : null;
}

/** Text to speech: base64 MP3, or null (the browser's voice is used instead). */
export async function synthesize(text: string, voice: 'gawah' | 'lender' = 'gawah', opts: SarvamOpts = {}): Promise<string | null> {
  const clean = text.trim();
  if (!clean || clean.length > TTS_MAX_CHARS) return null;
  // Bulbul v4 Flash first; if this account or voice is refused, the older Bulbul v3 voice.
  const tries = [
    { model: 'bulbul:v4-flash', speaker: (SARVAM_VOICES[opts.lang ?? 'hi-IN'] ?? SARVAM_VOICES['hi-IN'])[voice] },
    { model: 'bulbul:v3', speaker: voice === 'gawah' ? 'priya' : 'shubh' },
  ];
  for (const t of tries) {
    const body = JSON.stringify({
      text: clean,
      language_code: opts.lang ?? 'hi-IN',
      ...t,
      pace: voice === 'gawah' ? 0.95 : 1,
      output_audio_codec: 'mp3',
    });
    const out = (await post(SARVAM_TTS_URL, body, { 'content-type': 'application/json' }, opts)) as { audios?: unknown } | null;
    if (Array.isArray(out?.audios) && typeof out.audios[0] === 'string') return out.audios.join('');
    if (!/^(400|404|422)/.test(lastError)) break; // key, quota or network: another voice will not help
  }
  return null;
}

/** Sentences packed into pieces the translator accepts (1000 characters). */
function pieces(text: string, max = 900): string[] {
  const out: string[] = [];
  for (const s of text.split(/(?<=[।.?!])\s+/)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + s.length < max) out[out.length - 1] = `${last} ${s}`;
    else out.push(s.slice(0, max));
  }
  return out;
}

/** Translate between Hindi and her language; null on any problem. Numbers stay as 0-9 for the rules. */
export async function translate(text: string, from: string, to: string, opts: SarvamOpts = {}): Promise<string | null> {
  if (!text.trim()) return null;
  const parts = await Promise.all(
    pieces(text.trim()).map(async (input) => {
      const body = JSON.stringify({
        input,
        source_language_code: from,
        target_language_code: to,
        model: 'mayura:v1',
        // Plain spoken style out loud; faithful wording for what the rules and the evidence read.
        mode: to === 'hi-IN' ? 'formal' : 'modern-colloquial',
        speaker_gender: 'Female',
        numerals_format: 'international',
      });
      const out = (await post(SARVAM_TRANSLATE_URL, body, { 'content-type': 'application/json' }, opts)) as { translated_text?: unknown } | null;
      return typeof out?.translated_text === 'string' && out.translated_text.trim() ? out.translated_text.trim() : null;
    }),
  );
  return parts.every((p) => p !== null) ? parts.join(' ') : null;
}
