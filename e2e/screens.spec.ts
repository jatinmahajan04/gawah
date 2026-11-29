import { expect, test } from '@playwright/test';
import { LENDER, app, exampleToConfirm, openDebug, ruleStatuses, say, store, waitListening } from './helpers';

test.beforeEach(async ({ page }) => {
  await openDebug(page);
});

test('filed complaint appears in the list, opens as a letter, and reset clears it', async ({ page }) => {
  await exampleToConfirm(page);
  await say(page, 'confirm', 'हाँ');
  await expect(page.getByTestId('letter')).toBeVisible();
  const ref = (await page.getByTestId('complaint-ref').innerText()).trim();

  await page.getByTestId('nav-complaints').click();
  const card = page.getByTestId('complaint-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(ref);
  await expect(card).toContainText(LENDER);

  await card.click();
  await expect(app(page)).toHaveAttribute('data-state', 'view');
  await expect(page.getByTestId('complaint-ref')).toHaveText(ref);
  expect(await ruleStatuses(page.getByTestId('letter'))).toMatchObject({ 1: 'fail', 2: 'fail', 3: 'fail' });
  await page.getByTestId('letter-back').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'list');

  // Survives a reload (localStorage).
  await page.reload();
  await page.getByTestId('nav-complaints').click();
  await expect(page.getByTestId('complaint-card')).toHaveCount(1);

  await page.getByTestId('nav-settings').click();
  await page.getByTestId('reset').click();
  await page.getByTestId('reset-cancel').click();
  expect((await store(page)).complaints).toHaveLength(1);
  await page.getByTestId('reset').click();
  await page.getByTestId('reset-confirm').click();
  expect((await store(page)).complaints).toHaveLength(0);
  await page.getByTestId('nav-complaints').click();
  await expect(page.getByTestId('complaint-card')).toHaveCount(0);
});

test('switching tabs stops listening; the mic on home starts a new complaint', async ({ page }) => {
  await waitListening(page, 'greeting');
  await page.getByTestId('nav-calls').click();
  await expect(app(page)).toHaveAttribute('data-listening', 'false');
  await expect(app(page)).toHaveAttribute('data-state', 'pick');
  expect(await page.evaluate(() => (window as unknown as { gawahDebug: { isListening(): boolean } }).gawahDebug.isListening())).toBe(false);

  await page.getByTestId('nav-home').click();
  await page.getByTestId('mic').click();
  await waitListening(page, 'greeting');
  await expect(page.getByTestId('caption')).toHaveText('बताइए, क्या हुआ?');
});

test('phone width: mic, captions and tabs fit on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await exampleToConfirm(page);
  for (const id of ['mic', 'caption', 'nav-home', 'nav-complaints', 'nav-calls', 'nav-ask']) {
    await expect(page.getByTestId(id)).toBeInViewport();
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await say(page, 'confirm', 'हाँ');
  await expect(page.getByTestId('letter')).toBeVisible();
  await expect(page.getByTestId('complaint-status')).toBeInViewport();
});
