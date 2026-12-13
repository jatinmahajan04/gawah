// Sentences the rules were not sure about, kept so a person can improve the phrase lists and add them to the
// tests. Stays in this browser; nothing is sent anywhere and nothing changes by itself.

export type Case = {
  at: string;
  /** The judged words only, with the lender's name and numbers removed. Other names may remain. */
  said: string;
  /** weak / none: the threat check. miss: a sentence the rules could not read. */
  rules: 'weak' | 'none' | 'miss';
  /** For a miss: what was being asked (lender, datetime, correction...). */
  field?: string;
  /** The AI's threat opinion; for a miss, 'filled' or 'failed'. */
  ai: string;
  /** Her own answer, the label. null: she was not asked. */
  her: 'yes' | 'no' | 'unsure' | null;
};

export const CASES_KEY = 'gawah:cases';
const MAX = 200;

// Used when localStorage is missing or blocked (tests, private mode).
let memory = '[]';

function read(): string {
  try {
    return globalThis.localStorage?.getItem(CASES_KEY) ?? memory;
  } catch {
    return memory;
  }
}

function write(v: string): void {
  memory = v;
  try {
    globalThis.localStorage?.setItem(CASES_KEY, v);
  } catch {
    /* storage blocked: the complaint does not depend on this */
  }
}

export function loadCases(): Case[] {
  try {
    const d = JSON.parse(read()) as unknown;
    return Array.isArray(d) ? (d as Case[]) : [];
  } catch {
    return [];
  }
}

export function redact(text: string, lender?: string): string {
  const t = lender ? text.split(lender).join('<कंपनी>') : text;
  return t.replace(/[0-9०-९]+/g, '#').slice(0, 300);
}

export function logCase(c: Omit<Case, 'at'>, lender?: string): void {
  const next = [...loadCases(), { ...c, said: redact(c.said, lender), at: new Date().toISOString().slice(0, 10) }];
  write(JSON.stringify(next.slice(-MAX)));
}

export function clearCases(): void {
  memory = '[]';
  try {
    globalThis.localStorage?.removeItem(CASES_KEY);
  } catch {
    /* nothing to clear */
  }
}
