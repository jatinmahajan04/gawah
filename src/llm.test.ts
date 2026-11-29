import { describe, expect, it } from 'vitest';
import { LLM_MODEL, extractSlotsLLM, getLlmKey, parseLlmSlots } from './llm';

const now = new Date(2026, 10, 29, 12, 0);
const ok = (text: string) =>
  ({ ok: true, json: async () => ({ content: [{ type: 'text', text }] }) }) as unknown as Response;

describe('llm', () => {
  it('no key -> {} without calling fetch', async () => {
    expect(getLlmKey()).toBeNull();
    let called = false;
    const r = await extractSlotsLLM('x', { now, fetchImpl: async () => ((called = true), ok('{}')) });
    expect(r).toEqual({});
    expect(called).toBe(false);
  });

  it('sends the right headers and parses JSON slots', async () => {
    let seen: RequestInit | undefined;
    const r = await extractSlotsLLM('सवेरा फाइनेंस वाले ने कल रात 10 बजे धमकी दी', {
      now,
      apiKey: 'test-key',
      fetchImpl: async (_u, init) => {
        seen = init;
        return ok('{"lender":"सवेरा फाइनेंस","date":"2026-11-28","hour":22,"minute":0,"ampmKnown":true,"familyContacted":false}');
      },
    });
    const h = seen?.headers as Record<string, string>;
    expect(h['x-api-key']).toBe('test-key');
    expect(h['x-api-version']).toBe('2023-06-01');
    expect(h['x-browser-access']).toBe('true');
    expect(JSON.parse(String(seen?.body)).model).toBe(LLM_MODEL);
    expect(r).toMatchObject({ lender: 'सवेरा फाइनेंस', datetime: { date: '2026-11-28', hour: 22, ampmKnown: true }, familyContacted: false });
  });

  it('errors, bad JSON and timeouts fall back to {}', async () => {
    expect(await extractSlotsLLM('x', { now, apiKey: 'k', fetchImpl: async () => Promise.reject(new Error('net')) })).toEqual({});
    expect(await extractSlotsLLM('x', { now, apiKey: 'k', fetchImpl: async () => ok('not json') })).toEqual({});
    const slow = () => new Promise<Response>(() => {});
    expect(await extractSlotsLLM('x', { now, apiKey: 'k', timeoutMs: 20, fetchImpl: slow })).toEqual({});
  });

  it('drops malformed fields', () => {
    expect(parseLlmSlots('{"hour": 30, "lender": 5, "callCount": "x"}')).toEqual({});
    expect(parseLlmSlots('{"hour": 10}')).toEqual({ datetime: { ampmKnown: false, text: '', hour: 10, minute: 0 } });
  });
});
