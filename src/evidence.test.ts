import { describe, expect, it } from 'vitest';
import { GENESIS, buildChain, ruleTags, sealOf, sha256Hex, verifyChain, type EvidenceDraft } from './evidence';

const drafts: EvidenceDraft[] = [
  { at: '2026-12-12T15:45:00.000Z', who: 'gawah', kind: 'line', text: 'यह कॉल ग्राहक की ओर से गवाह द्वारा रिकॉर्ड की जा रही है।' },
  { at: '2026-12-12T15:45:05.000Z', who: 'agent', kind: 'line', text: 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।', ruleIds: [2] },
  { at: '2026-12-12T15:45:12.000Z', who: 'borrower', kind: 'line', text: 'मैं 5 तारीख तक 2,000 रुपये दे दूँगी' },
];

describe('evidence hash chain', () => {
  it('sha256 matches the standard test vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('links every item to the previous one and verifies', async () => {
    const chain = await buildChain(drafts);
    expect(chain[0].prevHash).toBe(GENESIS);
    expect(chain[1].prevHash).toBe(chain[0].hash);
    expect(chain.map((c) => c.seq)).toEqual([1, 2, 3]);
    expect(await verifyChain(chain)).toEqual({ ok: true });
    expect(sealOf(chain)).toEqual({ algo: 'SHA-256', items: 3, head: chain[2].hash });
  });

  it('is reproducible: the same evidence gives the same seal', async () => {
    expect(sealOf(await buildChain(drafts)).head).toBe(sealOf(await buildChain(drafts)).head);
  });

  it('detects an edited word, and says where', async () => {
    const chain = await buildChain(drafts);
    const tampered = chain.map((c) => ({ ...c }));
    tampered[1].text = 'पैसे जल्दी जमा कर दीजिए।';
    expect(await verifyChain(tampered)).toEqual({ ok: false, brokenAt: 2 });
  });

  it('detects a removed or reordered item', async () => {
    const chain = await buildChain(drafts);
    expect(await verifyChain([chain[0], chain[2]])).toEqual({ ok: false, brokenAt: 2 });
    expect(await verifyChain([chain[1], chain[0], chain[2]])).toEqual({ ok: false, brokenAt: 1 });
  });

  it('detects a changed timestamp', async () => {
    const chain = (await buildChain(drafts)).map((c) => ({ ...c }));
    chain[2].at = '2026-12-12T11:00:00.000Z';
    expect(await verifyChain(chain)).toEqual({ ok: false, brokenAt: 3 });
  });

  it('tags each agent line with the rules it breaks', () => {
    expect(ruleTags('पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।')).toEqual([2]);
    expect(ruleTags('आपके भाई को बता देंगे कि आपने लोन नहीं चुकाया।')).toEqual([3]);
    expect(ruleTags('आपकी EMI 2,000 रुपये बाकी है।')).toEqual([]);
  });
});
