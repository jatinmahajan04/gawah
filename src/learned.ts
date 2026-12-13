// Threat phrases a person approved from the review panel. Kept in this browser. With none approved, the
// engine behaves exactly as if this file did not exist.

export const LEARNED_KEY = 'gawah:learned';

let memory = '[]';

// Falls back to memory when localStorage is missing or blocked (tests, private mode).
function read(): string {
  try {
    return globalThis.localStorage?.getItem(LEARNED_KEY) ?? memory;
  } catch {
    return memory;
  }
}

export function loadLearned(): string[] {
  try {
    const d = JSON.parse(read()) as unknown;
    return Array.isArray(d) ? d.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
  } catch {
    return [];
  }
}

export function saveLearned(list: string[]): void {
  memory = JSON.stringify(list);
  try {
    globalThis.localStorage?.setItem(LEARNED_KEY, memory);
  } catch {
    /* storage blocked: kept for this session */
  }
}

export const removeLearned = (phrase: string) => saveLearned(loadLearned().filter((p) => p !== phrase));

export function clearLearned(): void {
  memory = '[]';
  try {
    globalThis.localStorage?.removeItem(LEARNED_KEY);
  } catch {
    /* nothing to clear */
  }
}
