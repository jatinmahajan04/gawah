import { describe, expect, it } from 'vitest';
import { extractSlotsLLM, getLlmConfig, parseLlmSlots } from './llm';

const now = new Date(2026, 10, 29, 12, 0);
const ok = (text: string) =>
  ({ ok: true, json: async () => ({ choices: [{ message: { content: text } }] }) }) as unknown as Response;
const config = { key: 'test-key', url: 'https://llm.example.test/v1/chat/completions', model: 'test-model' };

describe('llm', () => {
  it('no key -> {} without calling fetch', async () => {
    expect(getLlmConfig()).toBeNull();
    let called = false;
    const r = await extractSlotsLLM('x', { now, fetchImpl: async () => ((called = true), ok('{}')) });
    expect(r).toEqual({});
    expect(called).toBe(false);
  });

  it('sends the configured URL, model and key and parses JSON slots', async () => {
    let seen: RequestInit | undefined;
    let url = '';
    const r = await extractSlotsLLM('सवेरा फाइनेंस वाले ने कल रात 10 बजे धमकी दी', {
      now,
      config,
      fetchImpl: async (u, init) => {
        url = u;
        seen = init;
        return ok('{"lender":"सवेरा फाइनेंस","date":"2026-11-28","hour":22,"minute":0,"ampmKnown":true,"familyContacted":false}');
      },
    });
    const h = seen?.headers as Record<string, string>;
    expect(url).toBe(config.url);
    expect(h.authorization).toBe('Bearer test-key');
    expect(JSON.parse(String(seen?.body)).model).toBe('test-model');
    expect(r).toMatchObject({ lender: 'सवेरा फाइनेंस', datetime: { date: '2026-11-28', hour: 22, ampmKnown: true }, familyContacted: false });
  });

  it('errors, bad JSON and timeouts fall back to {}', async () => {
    expect(await extractSlotsLLM('x', { now, config, fetchImpl: async () => Promise.reject(new Error('net')) })).toEqual({});
    expect(await extractSlotsLLM('x', { now, config, fetchImpl: async () => ok('not json') })).toEqual({});
    const slow = () => new Promise<Response>(() => {});
    expect(await extractSlotsLLM('x', { now, config, timeoutMs: 20, fetchImpl: slow })).toEqual({});
  });

  it('drops malformed fields', () => {
    expect(parseLlmSlots('{"hour": 30, "lender": 5, "callCount": "x"}')).toEqual({});
    expect(parseLlmSlots('{"hour": 10}')).toEqual({ datetime: { ampmKnown: false, text: '', hour: 10, minute: 0 } });
  });
});
