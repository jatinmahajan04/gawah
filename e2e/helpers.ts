// Shared helpers: drive Gawah through the debug input bus (?debug=1 installs window.gawahDebug).
import { expect, type Locator, type Page } from '@playwright/test';

export const LENDER = 'सवेरा फाइनेंस';
export const EXAMPLE =
  'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';

export const GREETING = 'नमस्ते, मैं गवाह हूँ। बताइए, क्या हुआ?';
export const Q_LENDER = 'किस कंपनी से लोन लिया है?';
export const Q_DATETIME = 'कॉल किस दिन और कितने बजे आई थी?';
export const Q_SAID = 'एजेंट ने क्या कहा?';
export const Q_FAMILY = 'क्या उन्होंने घर में या पड़ोस में किसी और से बात की?';
export const Q_PERIOD = 'सुबह या रात?';
export const IDLE_LINE = 'मैं यहीं हूँ, जब चाहें बोलिए।';
export const UNCLEAR_LINE = 'आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए।';
export const YESNO_HINT = 'हाँ या नहीं में बताइए।';
export const EDIT_QUESTION = 'क्या बदलना है?';
export const FILED_LINE = 'RBI लोकपाल को भेज दी गई';

type Debug = { text(t: string): void; low(t: string): void; silence(): void; isListening(): boolean };

export const app = (page: Page): Locator => page.getByTestId('app');

/** Open the app in debug mode; the complaint flow greets and listens. */
/** Open in debug mode as a returning user who already gave the one-time consent (unless firstTime). */
export async function openDebug(page: Page, opts: { firstTime?: boolean } = {}): Promise<void> {
  if (!opts.firstTime) {
    await page.addInitScript(() => {
      const k = 'gawah:v1';
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      if (d.consent === undefined) localStorage.setItem(k, JSON.stringify({ ...d, consent: true }));
    });
  }
  await page.goto('/?debug=1');
  await waitListening(page, 'greeting');
}

/** Wait until the flow sits in `state` with the mic open (so the next push lands in that state). */
export async function waitListening(page: Page, state: string): Promise<void> {
  await expect(app(page)).toHaveAttribute('data-state', state);
  await expect(app(page)).toHaveAttribute('data-listening', 'true');
  await expect.poll(() => page.evaluate(() => (window as unknown as { gawahDebug: Debug }).gawahDebug.isListening())).toBe(true);
}

/** Say `text` in `state` (waits for that state to be listening first). */
export async function say(page: Page, state: string, text: string): Promise<void> {
  await waitListening(page, state);
  const before = await page.getByTestId('user-line').count();
  await page.evaluate((t) => (window as unknown as { gawahDebug: Debug }).gawahDebug.text(t), text);
  await expect(page.getByTestId('user-line')).toHaveCount(before + 1);
}

/** Low-confidence speech in `state`. */
export async function sayLow(page: Page, state: string, text: string): Promise<void> {
  await waitListening(page, state);
  await page.evaluate((t) => (window as unknown as { gawahDebug: Debug }).gawahDebug.low(t), text);
}

/** Silence in `state` (mic timed out with nothing heard). */
export async function silence(page: Page, state: string): Promise<void> {
  await waitListening(page, state);
  await page.evaluate(() => (window as unknown as { gawahDebug: Debug }).gawahDebug.silence());
}

/** Every line Gawah has spoken so far (the conversation log keeps them even when visually hidden). */
export async function gawahLines(page: Page): Promise<string[]> {
  return page.getByTestId('gawah-line').allInnerTexts().then((xs) => xs.map((x) => x.trim()));
}

/** The last thing Gawah said contains `text`. */
export async function expectLastGawah(page: Page, text: string): Promise<void> {
  await expect.poll(async () => (await gawahLines(page)).at(-1) ?? '').toContain(text);
}

/** Saved store (localStorage gawah:v1). */
export async function store(page: Page): Promise<{ complaints: { ref: string; status: string; slots: { lender?: string } }[]; calls: unknown[] }> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('gawah:v1');
    const d = raw ? JSON.parse(raw) : {};
    return { complaints: d.complaints ?? [], calls: d.calls ?? [] };
  });
}

/** Rule statuses shown in the letter / call summary, as { 1: 'fail', ... }. */
export async function ruleStatuses(scope: Locator): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const id of [1, 2, 3, 4]) out[id] = await scope.getByTestId(`rule-${id}`).getAttribute('data-status');
  return out;
}

/**
 * The complaint example up to the read-back: description, lender answer, lender confirmation.
 * Leaves the flow listening in `confirm`.
 */
export async function exampleToConfirm(page: Page): Promise<void> {
  await say(page, 'greeting', EXAMPLE);
  await say(page, 'ask-lender', LENDER);
  await say(page, 'confirmLender', 'हाँ');
  await waitListening(page, 'confirm');
}
