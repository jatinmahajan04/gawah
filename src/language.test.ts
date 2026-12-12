import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeLang, directAnswer, ownWords, setLang, shown } from './language';
import { toHindi } from './speech/sarvam';
import { SARVAM_TRANSLATE_URL, translate } from './sarvam';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let store: Record<string, string>;
beforeEach(() => {
  store = {};
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('her language', () => {
  it('is Hindi unless chosen and a Sarvam key is there to translate', () => {
    expect(activeLang()).toBe('hi-IN');
    setLang('mr-IN');
    expect(activeLang()).toBe('hi-IN');
    store['gawah:sarvamKey'] = 'k';
    expect(activeLang()).toBe('mr-IN');
  });

  it('yes and no in Marathi and Kannada are read directly', () => {
    expect([directAnswer('होय.'), directAnswer('ಹೌದು'), directAnswer('नाही'), directAnswer('ಬೇಡ')]).toEqual(['हाँ', 'हाँ', 'नहीं', 'नहीं']);
    expect(directAnswer('काल रात्री एजंट आला')).toBeNull();
  });

  it('long text is translated in pieces under the limit, and one failed piece fails the whole', async () => {
    const sent: { input: string }[] = [];
    const long = 'यह एक लंबा वाक्य है। '.repeat(100);
    const out = await translate(long, 'hi-IN', 'kn-IN', {
      key: 'k',
      fetchImpl: async (url, init) => {
        expect(url).toBe(SARVAM_TRANSLATE_URL);
        sent.push(JSON.parse(String(init.body)));
        return reply({ translated_text: 'ಸರಿ' });
      },
    });
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.every((s) => s.input.length <= 1000)).toBe(true);
    expect(out).toBe(Array(sent.length).fill('ಸರಿ').join(' '));
    expect(await translate(long, 'hi-IN', 'kn-IN', { key: 'k', fetchImpl: async () => reply({}, 500) })).toBeNull();
  });

  it('her words become Hindi for the rules, and her own words are kept for screen and evidence', async () => {
    store['gawah:sarvamKey'] = 'k';
    setLang('mr-IN');
    vi.stubGlobal('fetch', async () => reply({ translated_text: 'कल रात एजेंट ने धमकी दी' }));
    const heard = { kind: 'speech' as const, alternatives: [{ transcript: 'x', confidence: 0.9 }] };
    const own = 'काल रात्री एजंटने धमकी दिली';
    expect(await toHindi(heard, own, 'mr-IN')).toEqual({ kind: 'speech', alternatives: [{ transcript: 'कल रात एजेंट ने धमकी दी', confidence: 0.95 }] });
    expect(shown('कल रात एजेंट ने धमकी दी', 'user')).toBe(own);
    expect(ownWords('कल रात एजेंट ने धमकी दी')).toBe(`मूल शब्द (मराठी): ${own}`);
  });
});
