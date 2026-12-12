import { afterEach, describe, expect, it, vi } from 'vitest';
import { SARVAM_CHAT_URL, SARVAM_STT_URL, SARVAM_TTS_URL, cleanKey, maskedKey, sarvamError, synthesize, transcribe } from './sarvam';
import { mergeTranscript } from './speech/sarvam';
import { getLlmConfig } from './llm';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const audio = new Blob(['x'], { type: 'audio/webm' });

afterEach(() => vi.unstubAllGlobals());

describe('speech to text', () => {
  it('sends the clip to Saaras v4 in Hindi with her lender names, key in the header only', async () => {
    let sent: { url: string; init: RequestInit } | undefined;
    const text = await transcribe(audio, ['सवेरा फाइनेंस', 'सवेरा फाइनेंस', ''], {
      key: 'k',
      fetchImpl: async (url, init) => {
        sent = { url, init };
        return reply({ transcript: ' कल रात 10 बजे ' });
      },
    });
    expect(text).toBe('कल रात 10 बजे');
    expect(sent!.url).toBe(SARVAM_STT_URL);
    expect(sent!.init.headers).toEqual({ 'api-subscription-key': 'k' });
    const form = sent!.init.body as FormData;
    expect([form.get('model'), form.get('language_code'), form.get('keyterms')]).toEqual(['saaras:v4', 'hi-IN', '["सवेरा फाइनेंस"]']);
  });

  it('returns null with no key, a refused key, a network error or a timeout', async () => {
    const never = () => new Promise<Response>(() => {});
    expect(await transcribe(audio, [], { key: '', fetchImpl: never })).toBeNull();
    expect(await transcribe(audio, [], { key: 'k', fetchImpl: async () => reply({}, 403) })).toBeNull();
    expect(await transcribe(audio, [], { key: 'k', fetchImpl: async () => Promise.reject(new Error('offline')) })).toBeNull();
    expect(await transcribe(audio, [], { key: 'k', fetchImpl: never, timeoutMs: 20 })).toBeNull();
  });
});

describe('text to speech', () => {
  it('asks Bulbul for Hindi MP3 and returns the audio', async () => {
    let body: Record<string, unknown> = {};
    const out = await synthesize('नमस्ते', 'gawah', {
      key: 'k',
      fetchImpl: async (url, init) => {
        expect(url).toBe(SARVAM_TTS_URL);
        body = JSON.parse(String(init.body));
        return reply({ audios: ['QUJD'] });
      },
    });
    expect(out).toBe('QUJD');
    expect(body).toMatchObject({ model: 'bulbul:v4-flash', language_code: 'hi-IN', output_audio_codec: 'mp3' });
  });
});

describe('falling back', () => {
  it("Saaras's words go first, the browser's stay behind them; no Saaras text changes nothing", () => {
    const heard = { kind: 'speech' as const, alternatives: [{ transcript: 'रौनक', confidence: 0.8 }] };
    expect(mergeTranscript(heard, 'शौनक')).toEqual({ kind: 'speech', alternatives: [{ transcript: 'शौनक', confidence: 0.95 }, heard.alternatives[0]] });
    expect(mergeTranscript(heard, null)).toBe(heard);
    expect(mergeTranscript({ kind: 'silence' }, 'x')).toEqual({ kind: 'silence' });
  });

  it('the Sarvam key alone turns on the understanding fallback with a Sarvam model', () => {
    const store: Record<string, string> = { 'gawah:sarvamKey': 'k' };
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null });
    expect(getLlmConfig()).toEqual({ key: 'k', url: SARVAM_CHAT_URL, model: 'sarvam-105b-conversations' });
  });
});

describe('telling why it failed', () => {
  it('a refused voice falls back to Bulbul v3; a refused key is reported and not retried', async () => {
    const models: string[] = [];
    const out = await synthesize('नमस्ते', 'gawah', {
      key: 'k',
      fetchImpl: async (_u, init) => {
        const model = JSON.parse(String(init.body)).model as string;
        models.push(model);
        return model === 'bulbul:v3' ? reply({ audios: ['QUJD'] }) : reply({ error: { code: 'invalid_request_error', message: 'bad speaker' } }, 400);
      },
    });
    expect([out, models]).toEqual(['QUJD', ['bulbul:v4-flash', 'bulbul:v3']]);

    let calls = 0;
    await synthesize('नमस्ते', 'gawah', {
      key: 'k',
      fetchImpl: async () => {
        calls++;
        return reply({ error: { code: 'invalid_api_key_error', message: 'wrong key' } }, 403);
      },
    });
    expect([calls, sarvamError()]).toEqual([1, '403 invalid_api_key_error: wrong key']);
  });
});

describe('pasted keys', () => {
  it('are cleaned of quotes, spaces and prefixes, and shown only masked', () => {
    for (const raw of [' sk_abc123xyz ', '"sk_abc123xyz"', 'Bearer sk_abc123xyz', 'SARVAM_API_KEY=sk_abc123xyz', 'sk_abc123​xyz\n'])
      expect(cleanKey(raw)).toBe('sk_abc123xyz');
    expect(maskedKey('sk_abc123xyz')).toBe('sk_…xyz, 12 characters');
  });
});
