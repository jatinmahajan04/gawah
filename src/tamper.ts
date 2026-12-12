// The regulator view's tamper test, for demos: what a dishonest middleman or insider would try.
// Each returns a changed copy; nothing here goes through Gawah, so no receipt is issued.
import type { Complaint } from './types';
import { buildChain, sealOf } from './evidence';

export const SOFTENED = 'एजेंट ने बस EMI याद दिलाया';

const target = (c: Complaint) => {
  const i = (c.chain ?? []).findIndex((x) => x.who === 'borrower' && (x.kind === 'statement' || x.kind === 'answer'));
  return i >= 0 ? i : 0;
};

/** Change her words in the evidence, without touching the hashes. */
export function editWord(c: Complaint): Complaint {
  const chain = (c.chain ?? []).map((x) => ({ ...x }));
  if (chain.length) chain[target(c)].text = SOFTENED;
  return { ...c, chain };
}

/** Change her words and rebuild every hash and the seal, so the chain holds together again. */
export async function rewriteAndReseal(c: Complaint): Promise<Complaint> {
  const edited = editWord(c).chain ?? [];
  const chain = await buildChain(edited.map(({ at, who, kind, text, ruleIds, audioHash }) => ({ at, who, kind, text, ...(ruleIds ? { ruleIds } : {}), ...(audioHash ? { audioHash } : {}) })));
  return { ...c, chain, seal: sealOf(chain), slots: { ...c.slots, agentSaid: SOFTENED } };
}

/** Change only what the letter shows (her quoted words), leaving the evidence alone. */
export function editLetter(c: Complaint): Complaint {
  const said = c.slots?.agentSaid ?? '';
  const swap = (t: string) => (said ? t.split(said).join(SOFTENED) : t);
  return { ...c, slots: { ...c.slots, agentSaid: SOFTENED }, letterHi: swap(c.letterHi), letterEn: swap(c.letterEn) };
}
