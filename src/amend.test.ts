import { beforeEach, describe, expect, it } from 'vitest';
import type { Complaint } from './types';
import { amendComplaint, classifyAmendment, pressureOf, statusLabel } from './amend';
import { buildChain, sealOf, verifyChain } from './evidence';
import { answerQuestion, clearStore, findComplaint } from './store';
import { regulatorStats } from './regulator';
import { buildComplaint } from './complaint';
import { checkRules } from './rules';

const FILED = new Date(2026, 11, 1, 10, 0);
const day = (n: number) => new Date(FILED.getTime() + n * 24 * 60 * 60 * 1000);

async function filed(lender = 'सवेरा फाइनेंस', at = FILED, seq = 1): Promise<Complaint> {
  const slots = { lender, agentSaid: 'घर आकर सबके सामने बेइज़्ज़ती करेंगे', agentSaidQuoted: true, datetime: { date: '2026-11-30', hour: 22, ampmKnown: true, text: 'कल रात 10 बजे' } };
  const rules = checkRules({ transcript: slots.agentSaid, agentSaid: slots.agentSaid, datetime: slots.datetime });
  const chain = await buildChain([
    { at: at.toISOString(), who: 'borrower', kind: 'statement', text: 'कल रात 10 बजे एजेंट ने कहा घर आकर सबके सामने बेइज़्ज़ती करेंगे' },
    { at: at.toISOString(), who: 'borrower', kind: 'confirm', text: 'हाँ' },
  ]);
  const c = buildComplaint({ slots, rules, now: at, seq, source: 'spoken', status: 'भेजी गई (डेमो)', chain, seal: sealOf(chain) } as never);
  return {
    ...c,
    verification: { checks: [], grade: 'B', tier: 1, routeHi: ['RBI लोकपाल'], routeEn: ['RBI Ombudsman'] },
  };
}

beforeEach(() => clearStore());

describe('classifyAmendment (rule-based)', () => {
  it.each([
    'मुझे शिकायत वापस लेनी है',
    'रहने दीजिए, समझौता हो गया',
    'cancel kar do',
    'शिकायत रद्द कर दो',
  ])('withdraw: %s', (t) => expect(classifyAmendment(t)).toBe('withdraw'));

  it.each([
    'गलती से बोल दिया था, उसने कुछ नहीं कहा',
    'उन्होंने ठीक से बात की थी',
    'धमकी नहीं दी थी',
    'मेरी गलती थी',
  ])('soften: %s', (t) => expect(classifyAmendment(t)).toBe('soften'));

  it.each([
    'उसने मेरी सास को भी फ़ोन किया था',
    'अगले दिन फिर से रात को फ़ोन आया',
    'हाँ एक बात और',
    'एजेंट पैसे वापस मांग रहा था',
  ])('unclear or extra detail is saved as an addition: %s', (t) => expect(classifyAmendment(t)).toBe('add'));
});

describe('amendComplaint: append, never edit', () => {
  it('keeps every original evidence item byte for byte and the seal stays intact', async () => {
    const c = await filed();
    const before = JSON.stringify(c.chain);
    const a = await amendComplaint(c, 'उसने मेरी सास को भी फ़ोन किया था', day(2));
    expect(JSON.stringify(a.chain!.slice(0, c.chain!.length))).toBe(before);
    expect(a.chain).toHaveLength(c.chain!.length + 2);
    expect(await verifyChain(a.chain!)).toEqual({ ok: true });
    expect(a.seal!.head).toBe(a.chain!.at(-1)!.hash);
    expect(a.amendments).toEqual([{ at: day(2).toISOString(), text: 'उसने मेरी सास को भी फ़ोन किया था', kind: 'add', daysAfter: 2 }]);
    // The original statement and status are unchanged.
    expect(a.slots).toEqual(c.slots);
    expect(a.status).toBe(c.status);
    expect(a.letterHi.startsWith(c.letterHi)).toBe(true);
  });

  it('editing an original item after an amendment still shows as tampered', async () => {
    const a = await amendComplaint(await filed(), 'एक बात और: अगले दिन फिर फ़ोन आया', day(1));
    a.chain![0] = { ...a.chain![0], text: 'एजेंट ने बस EMI याद दिलाया' };
    expect(await verifyChain(a.chain!)).toEqual({ ok: false, brokenAt: 1 });
  });

  it('a withdrawal keeps the case open, shows as a request, and the letter asks the regulator to call her', async () => {
    const a = await amendComplaint(await filed(), 'मुझे शिकायत वापस लेनी है', day(2));
    expect(a.status).toBe('भेजी गई (डेमो)');
    expect(statusLabel(a)).toBe('वापसी का अनुरोध (RBI पुष्टि करेगा)');
    expect(a.letterHi).toContain('मेरी पहली बात भी इस पत्र में वैसी ही है');
    expect(a.letterEn).toContain('Please call me from your own number');
  });
});

describe('pressureOf', () => {
  it('weakening is an alert; an addition within 7 days is a note; later additions nothing', async () => {
    const c = await filed();
    expect(pressureOf(c)).toBeNull();
    const w = pressureOf(await amendComplaint(c, 'रहने दो, समझौता हो गया', day(2)));
    expect(w?.level).toBe('alert');
    expect(w?.text).toMatch(/^Withdrawal requested 2 days after filing/);
    expect(pressureOf(await amendComplaint(c, 'धमकी नहीं दी थी', day(0)))?.text).toMatch(/^Statement softened the same day as filing/);
    expect(pressureOf(await amendComplaint(c, 'सास को भी फ़ोन किया', day(3)))).toEqual({ level: 'note', text: 'Changed 3 days after filing. Original kept.' });
    expect(pressureOf(await amendComplaint(c, 'सास को भी फ़ोन किया', day(20)))).toBeNull();
  });

  it('the regulator lists a pressure alert first, and still counts the case', async () => {
    const a = await amendComplaint(await filed(), 'शिकायत वापस लेनी है', day(1));
    const s = regulatorStats([a], [], true);
    expect(s.alerts[0]).toMatchObject({ kind: 'pressure', ref: a.ref, lender: 'सवेरा फाइनेंस' });
    expect(s.byTier[1]).toBe(regulatorStats([], [], true).byTier[1] + 1); // hers still counts
    expect(s.cases.find((k) => k.ref === a.ref)?.pressure?.level).toBe('alert');
  });
});

describe('finding a complaint by voice', () => {
  const now = new Date(2026, 11, 12, 12, 0);
  let list: Complaint[];
  beforeEach(async () => {
    list = [await filed('सवेरा फाइनेंस', new Date(2026, 11, 1, 10), 1), await filed('उजाला फाइनेंस', new Date(2026, 11, 5, 10), 1), await filed('सवेरा फाइनेंस', new Date(2026, 11, 10, 10), 1)];
    list = list.map((c, i) => ({ ...c, ref: `GW-2026120${i + 1}-001` }));
  });

  it('by company name, latest of that company', () => {
    expect(findComplaint('उजाला वाली शिकायत का क्या हुआ', list, now)?.ref).toBe(list[1].ref);
    expect(findComplaint('सवेरा फाइनेंस वाली', list, now)?.ref).toBe(list[2].ref);
  });

  it('by order, oldest first', () => {
    expect(findComplaint('पहली शिकायत', list, now)?.ref).toBe(list[0].ref);
    expect(findComplaint('दूसरी वाली का क्या हुआ', list, now)?.ref).toBe(list[1].ref);
    expect(findComplaint('चौथी शिकायत', list, now)).toBeNull();
  });

  it('by filing date', () => {
    expect(findComplaint('5 दिसंबर वाली शिकायत', list, now)?.ref).toBe(list[1].ref);
  });

  it('nothing pointed at: null, so the generic answers still work', () => {
    expect(findComplaint('मेरी शिकायत का क्या हुआ', list, now)).toBeNull();
    expect(findComplaint('आख़िरी शिकायत', list, now)).toBeNull();
    expect(findComplaint('10 दिन पहले वाली बात', [], now)).toBeNull();
  });

  it('answerQuestion: status of a named complaint, the full list, and amendments in the answer', async () => {
    const data = { complaints: list, calls: [], promises: [] };
    expect(answerQuestion('उजाला वाली शिकायत का क्या हुआ?', data, now)).toMatch(/^आपकी उजाला फाइनेंस वाली शिकायत, नंबर GW, 2026 12 02/);
    expect(answerQuestion('मेरी शिकायत का क्या हुआ?', data, now)).toMatch(/^आपकी आख़िरी शिकायत, नंबर GW, 2026 12 03/);
    const all = answerQuestion('मेरी सारी शिकायतें बताओ', data, now);
    expect(all).toMatch(/^आपकी तीन शिकायतें हैं। पहली, सवेरा फाइनेंस, 1 दिसंबर/);
    expect(all).toContain('दूसरी, उजाला फाइनेंस, 5 दिसंबर');
    expect(answerQuestion('कितनी शिकायतें भेजी हैं?', data, now)).toMatch(/^आपने 3 शिकायतें भेजी हैं।/);

    const w = await amendComplaint(list[1], 'शिकायत वापस लेनी है', day(5));
    const d2 = { ...data, complaints: [list[0], w, list[2]] };
    expect(answerQuestion('उजाला वाली शिकायत का क्या हुआ?', d2, now)).toContain('आपने इसे वापस लेने को कहा है। आपकी पहली बात भी RBI के पास है');
  });

  it('a saved ration complaint can be asked about', () => {
    const data = {
      complaints: [],
      calls: [],
      promises: [],
      records: [{ ref: 'GR-20261211-001', createdAt: new Date(2026, 11, 11).toISOString(), moduleId: 'pds-ration', text: 'राशन वाला कम अनाज देता है', routeHi: 'ज़िला शिकायत अधिकारी', status: 'सहेजी गई' as const }],
    };
    expect(answerQuestion('मेरी राशन वाली शिकायत का क्या हुआ?', data, now)).toMatch(/^आपकी राशन वाली शिकायत, नंबर GR, 2026 12 11, 0 0 1, सहेजी गई है/);
    expect(answerQuestion('सारी शिकायतें बताओ', data, now)).toContain('एक और शिकायत सहेजी गई है');
  });
});
