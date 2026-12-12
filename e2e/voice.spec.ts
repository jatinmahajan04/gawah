import { expect, test } from '@playwright/test';
import {
  GREETING,
  IDLE_LINE,
  UNCLEAR_LINE,
  app,
  exampleToConfirm,
  expectLastGawah,
  gawahLines,
  openDebug,
  say,
  sayLow,
  silence,
  store,
  waitListening,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await openDebug(page);
});

test('silence: first repeats the question, second says मैं यहीं हूँ and goes idle; mic resumes', async ({ page }) => {
  await silence(page, 'greeting');
  await waitListening(page, 'greeting');
  expect(await gawahLines(page)).toEqual([GREETING, GREETING]);

  await silence(page, 'greeting');
  await expect(app(page)).toHaveAttribute('data-idle', 'true');
  await expectLastGawah(page, IDLE_LINE);
  await expect(app(page)).toHaveAttribute('data-listening', 'false');

  // The mic button resumes the same question.
  await page.getByTestId('mic').click();
  await waitListening(page, 'greeting');
  await expect(app(page)).toHaveAttribute('data-idle', 'false');
  await expectLastGawah(page, GREETING);
});

test('silence via the debug panel button', async ({ page }) => {
  await waitListening(page, 'greeting');
  await page.getByTestId('debug-silence').click();
  await waitListening(page, 'greeting');
  await page.getByTestId('debug-silence').click();
  await expectLastGawah(page, IDLE_LINE);
});

test('low confidence speech asks her to say it again and keeps listening', async ({ page }) => {
  await sayLow(page, 'greeting', 'कुछ अस्पष्ट');
  await expectLastGawah(page, UNCLEAR_LINE);
  await waitListening(page, 'greeting');

  // The debug panel button does the same; a yes/no question is not answered by noise.
  await exampleToConfirm(page);
  await page.getByTestId('debug-input').fill('हाँ');
  await page.getByTestId('debug-low').click();
  await expectLastGawah(page, UNCLEAR_LINE);
  await waitListening(page, 'confirm');
  expect((await store(page)).complaints).toHaveLength(0);
});

test('ask: counts the filed complaint; an unknown question gets यह मेरे पास नहीं है', async ({ page }) => {
  await exampleToConfirm(page);
  await say(page, 'confirm', 'हाँ');
  await expect(page.getByTestId('letter')).toBeVisible();

  await page.getByTestId('nav-ask').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'ask');
  await say(page, 'ask', 'कितनी शिकायतें भेजी हैं?');
  await expectLastGawah(page, 'आपने एक शिकायत भेजी है।');
  await expect(app(page)).toHaveAttribute('data-state', 'done');

  // Ask again with the mic button.
  await page.getByTestId('mic').click();
  await say(page, 'ask', 'आज मौसम कैसा रहेगा?');
  await expectLastGawah(page, 'यह मेरे पास नहीं है।');
});

test('typing in the debug box and pressing send answers the current question', async ({ page }) => {
  await waitListening(page, 'greeting');
  await page.getByTestId('debug-input').fill('सवेरा फाइनेंस के एजेंट ने कल रात 10 बजे फ़ोन करके धमकी दी');
  await page.getByTestId('debug-send').click();
  await waitListening(page, 'confirmLender');
  await expect(page.getByTestId('user-line').last()).toContainText('धमकी दी');
});

test('after three failed tries a typing box appears, and typed text goes through the same pipeline', async ({ page }) => {
  const { openDebug, say, expectLastGawah } = await import('./helpers');
  await openDebug(page);
  await say(page, 'greeting', 'कल रात 10 बजे सवेरा फाइनेंस वाले का फ़ोन आया');
  await expect(page.getByTestId('fallback-text')).toHaveCount(0);
  await say(page, 'ask-agentSaid', 'एजेंट ने');
  await say(page, 'ask-agentSaid', 'हाँ जी');
  await expect(page.getByTestId('fallback-text')).toHaveCount(0);
  await say(page, 'ask-agentSaid', 'वो');
  await expect(page.getByTestId('fallback-text')).toBeVisible();
  await page.getByTestId('fallback-text').fill('एजेंट ने कहा घर आकर मारेंगे');
  await page.getByTestId('fallback-send').click();
  await expectLastGawah(page, 'सवेरा फाइनेंस, सही?');
  await expect(page.getByTestId('fallback-text')).toHaveCount(0);
});
