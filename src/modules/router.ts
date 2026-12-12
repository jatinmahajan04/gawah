// Picks the complaint module for what she said. Loan-recovery signals (a lender, an agent, a threat, family
// contacted) win ties, because that is Gawah's deepest module and the one most users come for.
import type { Alternative } from '../types';
import { normalizeHi, tokenize } from '../parse/numbers';
import { findFamily, findLender, findThreat } from '../parse/slots';
import { MODULES, type ModuleDef } from './registry';

export type Route =
  | { kind: 'module'; module: ModuleDef; score: number }
  /** Nothing to go on yet ("शिकायत करनी है"): ask what happened. */
  | { kind: 'vague' }
  /** Said something real, but no module matched: ask which topic. */
  | { kind: 'unknown' };

const phrases = (m: ModuleDef) => m.triggers.map((t) => tokenize(t).map((x) => x.norm));

/** Distinct places in the sentence where a trigger starts ("राशन" inside "राशन कार्ड" counts once). */
function hits(words: string[], m: ModuleDef): number {
  const starts = new Set<number>();
  for (const p of phrases(m)) {
    if (!p.length) continue;
    for (let i = 0; i + p.length <= words.length; i++) {
      if (p.every((w, k) => words[i + k] === w)) starts.add(i);
    }
  }
  return starts.size;
}

function scoreText(text: string): Map<string, number> {
  const words = tokenize(text).map((t) => t.norm);
  const scores = new Map<string, number>();
  for (const m of MODULES) scores.set(m.id, hits(words, m));
  // Gawah's own parsers are stronger loan signals than single trigger words.
  const loanExtra = (findLender(text) ? 2 : 0) + (findThreat(text) ? 1 : 0) + (findFamily(text)?.contacted ? 1 : 0);
  scores.set('loan-recovery', (scores.get('loan-recovery') ?? 0) + loanExtra);
  return scores;
}

const GENERIC = new Set(
  ['शिकायत', 'shikayat', 'complaint', 'करनी', 'करना', 'है', 'हैं', 'मुझे', 'mujhe', 'हमें', 'एक', 'karni', 'hai', 'help', 'मदद', 'चाहिए', 'बात']
    .map(normalizeHi),
);

/** Route the utterance (all recognition alternatives are tried; the strongest wins). */
export function routeComplaint(alts: Alternative[] | string): Route {
  const texts = typeof alts === 'string' ? [alts] : alts.map((a) => a.transcript);
  let best: { module: ModuleDef; score: number } | null = null;
  for (const t of texts) {
    const scores = scoreText(t);
    const loan = scores.get('loan-recovery') ?? 0;
    for (const m of MODULES) {
      const s = scores.get(m.id) ?? 0;
      if (s === 0) continue;
      // Ties and anything with a loan signal go to the loan module.
      if (m.id !== 'loan-recovery' && loan >= s) continue;
      if (!best || s > best.score || (s === best.score && m.id === 'loan-recovery')) best = { module: m, score: s };
    }
  }
  if (best) return { kind: 'module', ...best };
  const words = tokenize(texts[0] ?? '').map((t) => t.norm).filter((w) => !GENERIC.has(w));
  return words.length < 3 ? { kind: 'vague' } : { kind: 'unknown' };
}

/** Answer to "किस बारे में शिकायत है?": a module, or null. */
export function routeTopicAnswer(alts: Alternative[] | string): ModuleDef | null {
  const r = routeComplaint(alts);
  return r.kind === 'module' ? r.module : null;
}
