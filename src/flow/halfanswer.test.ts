import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore } from '../store';
import { findLender } from '../parse/slots';
import { FAMILY_WHO, complaintFlow, guardSlots } from './complaint';
import { FakeIO, TEST_NOW, play } from './testkit';

beforeEach(() => clearStore());

describe('reported from live testing', () => {
  it('"नहीं सवेरा फाइनेंस" and "फोन आया सवेरा फाइनेंस से" give the bare company name', () => {
    expect(findLender('नहीं सवेरा फाइनेंस')).toBe('सवेरा फाइनेंस');
    expect(findLender('रात को फोन आया सवेरा फाइनेंस से')).toBe('सवेरा फाइनेंस');
  });

  it('a half answer to "किससे बात की?" is asked again, not filed', async () => {
    const io = new FakeIO(['कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने फ़ोन करके कहा कि जान से मार देंगे', 'हाँ', 'हाँ', 'हां उन्होंने कहा', 'हां उन्होंने क']);
    await play(complaintFlow, {}, [], io);
    expect(io.lines.filter((l) => l.includes(FAMILY_WHO)).length).toBeGreaterThanOrEqual(3);
    expect(io.lines.join(' ')).not.toContain('भेज दूँ');
  });

  it('an AI "agent said" that only says a call came is thrown away', () => {
    const her = '1 दिन पहले एजेंट का 10:00 बजे रात को फोन आया सवेरा फाइनेंस से और उसने फोन किया';
    expect(guardSlots({ agentSaid: her, lender: 'सवेरा फाइनेंस' }, her, TEST_NOW).agentSaid).toBeUndefined();
    const real = 'कहा पैसे तुरंत भरो';
    expect(guardSlots({ agentSaid: 'पैसे तुरंत भरो' }, real, TEST_NOW).agentSaid).toBe('पैसे तुरंत भरो');
  });
});
