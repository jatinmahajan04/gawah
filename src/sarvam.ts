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

export const SARVAM_VOICES = { gawah: 'sanchita_hi_assistant', lender: 'shubh_hi_recovery' } as const;

export function getSarvamKey(): string {
  try {
    return globalThis.localStorage?.getItem(SARVAM_KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setSarvamKey(key: string): void {
  try {
    const v = key.trim();
    if (v) globalThis.localStorage?.setItem(SARVAM_KEY_STORAGE, v);
    else globalThis.localStorage?.removeItem(SARVAM_KEY_STORAGE);
  } catch {
    /* storage blocked: the app works without it */
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type SarvamOpts = { key?: string; fetchImpl?: Fetch; timeoutMs?: number };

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
      resolve(null);
    }, opts.timeoutMs ?? SARVAM_TIMEOUT_MS);
  });
  const call = (async () => {
    try {
      const res = await doFetch(url, { method: 'POST', body, signal: ctrl.signal, headers: { ...headers, 'api-subscription-key': key } });
      return res.ok ? ((await res.json()) as unknown) : null;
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

/** Hindi speech to text. `keyterms` are names to listen for (her lender's), up to 50 of 64 characters. */
export async function transcribe(audio: Blob, keyterms: string[] = [], opts: SarvamOpts = {}): Promise<string | null> {
  if (!audio.size) return null;
  const form = new FormData();
  form.append('file', audio, audio.type.includes('mp4') ? 'speech.mp4' : 'speech.webm');
  form.append('model', 'saaras:v4');
  form.append('mode', 'transcribe');
  form.append('language_code', 'hi-IN');
  const terms = [...new Set(keyterms.map((t) => t.trim().slice(0, 64)).filter(Boolean))].slice(0, 50);
  if (terms.length) form.append('keyterms', JSON.stringify(terms));
  const out = (await post(SARVAM_STT_URL, form, {}, opts)) as { transcript?: unknown } | null;
  return typeof out?.transcript === 'string' && out.transcript.trim() ? out.transcript.trim() : null;
}

/** Text to speech: base64 MP3, or null (the browser's voice is used instead). */
export async function synthesize(text: string, voice: 'gawah' | 'lender' = 'gawah', opts: SarvamOpts = {}): Promise<string | null> {
  const clean = text.trim();
  if (!clean || clean.length > TTS_MAX_CHARS) return null;
  const body = JSON.stringify({
    text: clean,
    language_code: 'hi-IN',
    model: 'bulbul:v4-flash',
    speaker: SARVAM_VOICES[voice],
    pace: voice === 'gawah' ? 0.95 : 1,
    output_audio_codec: 'mp3',
    enable_preprocessing: true,
  });
  const out = (await post(SARVAM_TTS_URL, body, { 'content-type': 'application/json' }, opts)) as { audios?: unknown } | null;
  return Array.isArray(out?.audios) && typeof out.audios[0] === 'string' ? out.audios.join('') : null;
}
