// Tamper-evident evidence: each item is hashed together with the previous item's hash (a hash chain).
// Changing, removing or reordering anything later breaks every hash after it, and verifyChain says where.
import type { EvidenceItem, EvidenceSeal } from './types';
import { checkRules } from './rules';

export const GENESIS = '0'.repeat(64);

export type EvidenceDraft = Omit<EvidenceItem, 'seq' | 'prevHash' | 'hash'>;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(data: string | ArrayBuffer): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  return hex(await crypto.subtle.digest('SHA-256', bytes));
}

/** The exact bytes hashed for an item: fixed field order, so the hash is reproducible anywhere. */
function canonical(prevHash: string, it: Omit<EvidenceItem, 'hash'>): string {
  return JSON.stringify([prevHash, it.seq, it.at, it.who, it.kind, it.text, it.ruleIds ?? [], it.audioHash ?? '']);
}

export async function buildChain(drafts: EvidenceDraft[]): Promise<EvidenceItem[]> {
  return extendChain([], drafts);
}

/** Append items after an existing chain. Earlier items are kept exactly as they are. */
export async function extendChain(chain: EvidenceItem[], drafts: EvidenceDraft[]): Promise<EvidenceItem[]> {
  const out: EvidenceItem[] = [...chain];
  let prev = chain.at(-1)?.hash ?? GENESIS;
  for (const d of drafts) {
    const base: Omit<EvidenceItem, 'hash'> = { ...d, seq: out.length + 1, prevHash: prev };
    const hash = await sha256Hex(canonical(prev, base));
    out.push({ ...base, hash });
    prev = hash;
  }
  return out;
}

/** Recompute every hash. ok=false names the first item that no longer matches. */
export async function verifyChain(chain: EvidenceItem[]): Promise<{ ok: true } | { ok: false; brokenAt: number }> {
  let prev = GENESIS;
  for (const [i, it] of chain.entries()) {
    const { hash, ...rest } = it;
    if (it.prevHash !== prev || it.seq !== i + 1 || (await sha256Hex(canonical(prev, rest))) !== hash) return { ok: false, brokenAt: i + 1 };
    prev = hash;
  }
  return { ok: true };
}

export function sealOf(chain: EvidenceItem[]): EvidenceSeal {
  return { algo: 'SHA-256', items: chain.length, head: chain.at(-1)?.hash ?? GENESIS };
}

/** Rules a single agent line breaks on its own (hours are judged for the call, not per line). */
export function ruleTags(text: string): number[] {
  return checkRules({ transcript: text, agentSaid: text })
    .filter((r) => r.status === 'fail' && r.id !== 1)
    .map((r) => r.id);
}

/** Short form of a hash for speech and screens: first 4 and last 4 characters. */
export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 4)}…${h.slice(-4)}` : h);
