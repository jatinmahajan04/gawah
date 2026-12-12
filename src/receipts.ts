// The regulator's receipts. When a sealed complaint is filed (or a change is added), the seal's final
// hash is copied to the regulator, which keeps it. Later the regulator checks the complaint against its
// own receipts, not against the seal stored with the complaint, so rewriting a complaint and
// recalculating every hash still fails: it no longer matches what the regulator received.
// Prototype: there is no server, so the regulator's copy lives under a separate storage key.
import type { Complaint, EvidenceItem } from './types';
import { verifyChain } from './evidence';
import { brokenRules } from './rules';

export const RECEIPTS_KEY = 'gawah:regulator-receipts';

/** One receipt: the chain had `items` items and its last hash was `head` when the regulator received it. */
export type Receipt = { items: number; head: string; at: string /* ISO */; fields?: string };

/** What the letter says, as the regulator received it: lender, her words, when, rules, tier and both letters. */
export function fieldsOf(c: Complaint): string {
  const dt = c.slots?.datetime;
  return JSON.stringify([
    c.ref,
    c.slots?.lender ?? '',
    c.slots?.agentSaid ?? '',
    dt?.date ?? '',
    dt?.hour ?? '',
    brokenRules(c.rules ?? []).map((r) => r.id),
    c.verification?.tier ?? '',
    c.letterHi ?? '',
    c.letterEn ?? '',
  ]);
}
type Inbox = Record<string, Receipt[]>;

let memory: string | null = null;

function ls(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

function read(): Inbox {
  try {
    const raw = ls()?.getItem(RECEIPTS_KEY) ?? memory;
    const d = raw ? (JSON.parse(raw) as unknown) : {};
    return d && typeof d === 'object' && !Array.isArray(d) ? (d as Inbox) : {};
  } catch {
    return {};
  }
}

function write(d: Inbox | null): void {
  const v = d === null ? null : JSON.stringify(d);
  memory = v;
  try {
    const s = ls();
    if (!s) return;
    if (v === null) s.removeItem(RECEIPTS_KEY);
    else s.setItem(RECEIPTS_KEY, v);
  } catch {
    /* blocked: keep the in-memory copy */
  }
}

export function receiptsFor(ref: string): Receipt[] {
  const list = read()[ref];
  return Array.isArray(list) ? list : [];
}

/**
 * Called whenever Gawah saves a complaint. A receipt is issued the first time a sealed complaint is saved,
 * and again only when the chain has grown (a change was appended). A same-length chain with a different
 * head is never receipted: Gawah has no way to rewrite evidence, so that would not be a real filing.
 */
export function issueReceipt(c: Complaint, now: Date = new Date()): Receipt | null {
  const chain = c.chain;
  if (!c.ref || !chain?.length) return null;
  const list = receiptsFor(c.ref);
  const last = list.at(-1);
  if (last && chain.length <= last.items) return null;
  const r: Receipt = { items: chain.length, head: chain.at(-1)!.hash, at: now.toISOString(), fields: fieldsOf(c) };
  write({ ...read(), [c.ref]: [...list, r] });
  return r;
}

export function clearReceipts(): void {
  write(null);
}

/** The receipt number she can be shown: first 4 and last 4 characters of the latest receipt. */
export function receiptCode(ref: string): string | null {
  const h = receiptsFor(ref).at(-1)?.head;
  return h ? `${h.slice(0, 4)}…${h.slice(-4)}` : null;
}

export type SealCheck =
  /** Every hash recomputes and matches every receipt the regulator holds. */
  | { status: 'intact' }
  /** Hashes recompute, but there is no receipt to compare with (filed before receipts existed). */
  | { status: 'no-receipt' }
  /** A word, time or order was changed without recalculating: the chain itself is broken at `at`. */
  | { status: 'tampered'; at: number; item?: EvidenceItem }
  /** The chain was rebuilt with new hashes: it holds together but no longer matches the receipt. */
  | { status: 'rewritten'; at: number }
  /** Items were removed after the regulator received them. */
  | { status: 'shortened'; items: number; expected: number }
  /** Items were added that the regulator never received (not through Gawah). */
  | { status: 'unreceipted'; extra: number }
  /** The evidence is fine but the letter (lender, her words, time, rules) was edited after filing. */
  | { status: 'letter-changed' };

/** The regulator's check: recompute the chain, then compare with its own receipts. */
export async function checkSeal(c: Pick<Complaint, 'chain'> & Partial<Complaint>, receipts: Receipt[]): Promise<SealCheck> {
  const list = c.chain ?? [];
  const inner = await verifyChain(list);
  if (!inner.ok) return { status: 'tampered', at: inner.brokenAt, item: list[inner.brokenAt - 1] };
  if (!receipts.length) return { status: 'no-receipt' };
  for (const r of receipts) {
    if (list.length < r.items) return { status: 'shortened', items: list.length, expected: r.items };
    if (list[r.items - 1].hash !== r.head) {
      // First item whose hash differs from what the regulator could have received: we only know the receipt
      // point, so report the earliest receipt that fails.
      return { status: 'rewritten', at: r.items };
    }
  }
  const last = receipts.at(-1)!;
  if (list.length > last.items) return { status: 'unreceipted', extra: list.length - last.items };
  if (last.fields !== undefined && c.ref && last.fields !== fieldsOf(c as Complaint)) return { status: 'letter-changed' };
  return { status: 'intact' };
}
