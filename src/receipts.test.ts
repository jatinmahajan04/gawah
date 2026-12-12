import { beforeEach, describe, expect, it } from 'vitest';
import type { Complaint } from './types';
import { buildChain, sealOf } from './evidence';
import { buildComplaint } from './complaint';
import { checkRules } from './rules';
import { amendComplaint } from './amend';
import { clearStore, loadStore, overwriteComplaintForDemo, saveComplaint } from './store';
import { checkSeal, issueReceipt, receiptCode, receiptsFor } from './receipts';
import { editLetter, editWord, rewriteAndReseal } from './tamper';

const AT = new Date(2026, 11, 1, 10, 0);

async function filed(): Promise<Complaint> {
  const dt = { date: '2026-11-30', hour: 22, ampmKnown: true, text: 'कल रात 10 बजे' };
  const slots = { lender: 'सवेरा फाइनेंस', agentSaid: 'घर आकर सबके सामने बेइज़्ज़ती करेंगे', agentSaidQuoted: true, datetime: dt };
  const rules = checkRules({ transcript: slots.agentSaid, agentSaid: slots.agentSaid, datetime: dt });
  const chain = await buildChain([
    { at: AT.toISOString(), who: 'gawah', kind: 'readback', text: 'बताइए, क्या हुआ?' },
    { at: AT.toISOString(), who: 'borrower', kind: 'statement', text: 'कल रात 10 बजे एजेंट ने कहा घर आकर सबके सामने बेइज़्ज़ती करेंगे' },
    { at: AT.toISOString(), who: 'borrower', kind: 'confirm', text: 'हाँ' },
  ]);
  const c = buildComplaint({ slots, rules, now: AT, seq: 1, source: 'spoken', status: 'भेजी गई (डेमो)', chain, seal: sealOf(chain) } as never);
  return { ...c, verification: { checks: [], grade: 'B', tier: 1, routeHi: ['RBI लोकपाल'], routeEn: ['RBI Ombudsman'] } };
}

const check = (c: Complaint) => checkSeal(c, receiptsFor(c.ref));

beforeEach(() => clearStore());

describe('regulator receipts', () => {
  it('saving a filed complaint issues one receipt; the untouched complaint checks out against it', async () => {
    const c = await filed();
    saveComplaint(c);
    expect(receiptsFor(c.ref)).toHaveLength(1);
    expect(receiptsFor(c.ref)[0]).toMatchObject({ items: 3, head: c.chain!.at(-1)!.hash });
    expect(receiptCode(c.ref)).toMatch(/^[0-9a-f]{4}…[0-9a-f]{4}$/);
    expect(await check(loadStore().complaints[0])).toEqual({ status: 'intact' });
  });

  it('changing her words without recalculating: tampered, and it says which item', async () => {
    const c = await filed();
    saveComplaint(c);
    const r = await check(editWord(c));
    expect(r).toMatchObject({ status: 'tampered', at: 2 });
    expect(r.status === 'tampered' && r.item?.who).toBe('borrower');
  });

  it('the smart attack: rewrite her words AND recalculate every hash and the seal -> still caught by the receipt', async () => {
    const c = await filed();
    saveComplaint(c);
    const fake = await rewriteAndReseal(c);
    overwriteComplaintForDemo(fake);
    // Without the receipt this would pass: the chain holds together on its own.
    expect(await checkSeal(fake, [])).toEqual({ status: 'no-receipt' });
    expect(await check(loadStore().complaints[0])).toEqual({ status: 'rewritten', at: 3 });
    // And the fake save did not get a receipt of its own.
    expect(receiptsFor(c.ref)).toHaveLength(1);
  });

  it('changing only the letter (evidence untouched) is caught', async () => {
    const c = await filed();
    saveComplaint(c);
    const r = await check(editLetter(c));
    expect(r.status).toBe('record-changed');
    expect(r.status === 'record-changed' && r.fields).toEqual(expect.arrayContaining(['letterHi', 'letterEn', 'slots.agentSaid']));
  });

  it('removing evidence, or adding items outside Gawah, is caught', async () => {
    const c = await filed();
    saveComplaint(c);
    const shorter = await buildChain(c.chain!.slice(0, 2).map(({ at, who, kind, text }) => ({ at, who, kind, text })));
    expect(await check({ ...c, chain: shorter })).toEqual({ status: 'shortened', items: 2, expected: 3 });
    const longer = (await amendComplaint(c, 'उसने कुछ नहीं कहा था', AT)).chain!;
    expect(await check({ ...c, chain: longer })).toEqual({ status: 'unreceipted', extra: 2 });
  });

  it('a real change added through Gawah gets a new receipt and checks out; the original receipt still holds', async () => {
    const c = await filed();
    saveComplaint(c);
    const a = await amendComplaint(c, 'उसने मेरी सास को भी फ़ोन किया था', new Date(2026, 11, 2));
    saveComplaint(a);
    expect(receiptsFor(c.ref).map((r) => r.items)).toEqual([3, 5]);
    expect(await check(loadStore().complaints[0])).toEqual({ status: 'intact' });
    // Rewriting the original after the change: the first receipt catches it.
    expect(await check(await rewriteAndReseal(a))).toEqual({ status: 'rewritten', at: 3 });
  });

  it('a same-length chain with a new head is never receipted', async () => {
    const c = await filed();
    saveComplaint(c);
    expect(issueReceipt(await rewriteAndReseal(c))).toBeNull();
  });

  it('any field edited outside Gawah shows, and says which: status, lender, tier, a later change relabelled', async () => {
    const c = await filed();
    saveComplaint(c);
    const fields = async (x: Complaint) => {
      const r = await check(x);
      return r.status === 'record-changed' ? r.fields : r.status;
    };
    expect(await fields({ ...c, status: 'सहेजी गई' })).toEqual(['status']);
    expect(await fields({ ...c, slots: { ...c.slots, lender: 'डेमो लेंडर B' } })).toEqual(['slots.lender']);
    expect(await fields({ ...c, verification: { ...c.verification!, tier: 3 } })).toEqual(['verification.tier']);

    // Hiding a withdrawal: relabel it as an addition to remove the pressure alert.
    const w = await amendComplaint(c, 'शिकायत वापस लेनी है', new Date(2026, 11, 2));
    saveComplaint(w);
    const hidden = { ...w, amendments: w.amendments!.map((a) => ({ ...a, kind: 'add' as const })) };
    expect(await fields(hidden)).toEqual(['amendments']);
    // Untouched, it still checks out.
    expect(await check(loadStore().complaints[0])).toEqual({ status: 'intact' });
  });

  it('reset clears the receipts too', async () => {
    const c = await filed();
    saveComplaint(c);
    clearStore();
    expect(receiptsFor(c.ref)).toEqual([]);
  });

  it('complaints without a chain get no receipt and nothing throws', () => {
    expect(issueReceipt({ ref: 'GW-1', chain: [] } as unknown as Complaint)).toBeNull();
  });
});
