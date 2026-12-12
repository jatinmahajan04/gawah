// Her language. Gawah's rules read Hindi, so for Marathi or Kannada the voice layer translates both ways
// with Sarvam: her words into Hindi for the rules, Gawah's Hindi lines into her language to speak and show.
// Hindi is the default and nothing here touches it. Needs a Sarvam key.
import { getSarvamKey } from './sarvam';

export const LANG_STORAGE = 'gawah:lang';
export const LANGS = { 'hi-IN': 'हिन्दी', 'mr-IN': 'मराठी', 'kn-IN': 'ಕನ್ನಡ' } as const;
export type Lang = keyof typeof LANGS;
const HINDI_NAME: Record<Lang, string> = { 'hi-IN': 'हिंदी', 'mr-IN': 'मराठी', 'kn-IN': 'कन्नड़' };

export function chosenLang(): Lang {
  try {
    const v = globalThis.localStorage?.getItem(LANG_STORAGE);
    return v && v in LANGS ? (v as Lang) : 'hi-IN';
  } catch {
    return 'hi-IN';
  }
}

/** The language in use: the chosen one only while a Sarvam key is there to translate. */
export const activeLang = (): Lang => (getSarvamKey() ? chosenLang() : 'hi-IN');

export function setLang(lang: Lang): void {
  try {
    globalThis.localStorage?.setItem(LANG_STORAGE, lang);
  } catch {
    /* storage blocked: stays Hindi */
  }
  changed();
}

// ---------- what was translated, so screens and evidence can show her words ----------

const local = new Map<string, string>(); // Gawah's Hindi line -> her language
const original = new Map<string, string>(); // Hindi the rules read -> her own words
let version = 0;
const listeners = new Set<() => void>();
function changed() {
  version++;
  listeners.forEach((f) => f());
}
export const subscribeLang = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const langVersion = () => version;

export function rememberLine(hindi: string, lang: Lang, text: string): void {
  local.set(`${lang}:${hindi}`, text);
  changed();
}
export function rememberOriginal(hindi: string, own: string): void {
  original.set(hindi, own);
  changed();
}

/** A line as it should appear on screen: her language for Gawah's lines, her own words for hers. */
export function shown(text: string, who: 'gawah' | 'lender' | 'user'): string {
  const lang = activeLang();
  if (lang === 'hi-IN') return text;
  return (who === 'user' ? original.get(text) : local.get(`${lang}:${text}`)) ?? text;
}

/** For the sealed evidence: her own words beside the Hindi translation, or null if she spoke Hindi. */
export function ownWords(hindi: string): string | null {
  const own = original.get(hindi);
  return own ? `मूल शब्द (${HINDI_NAME[chosenLang()]}): ${own}` : null;
}

// Short answers are mapped directly: a translator can turn a bare "हो" into anything.
const YES = ['हो', 'होय', 'ಹೌದು', 'ಹೂಂ', 'ಸರಿ'];
const NO = ['नाही', 'नको', 'ಇಲ್ಲ', 'ಬೇಡ'];
export function directAnswer(text: string): 'हाँ' | 'नहीं' | null {
  const words = text.replace(/[।.,!?]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 2) return null;
  if (words.every((w) => YES.includes(w))) return 'हाँ';
  if (words.every((w) => NO.includes(w))) return 'नहीं';
  return null;
}
