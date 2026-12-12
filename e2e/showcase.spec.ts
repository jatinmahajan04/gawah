import { expect, test } from '@playwright/test';

test('one link holds both sides: the real app and the real regulator desk, as two tabs, with no prototype banner', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Her words');
  await expect(page.getByTestId('app')).toBeVisible();
  await expect(page.getByTestId('start')).toBeVisible();
  await expect(page.getByTestId('regulator')).toHaveCount(0);

  await page.getByTestId('tab-desk').click();
  await expect(page.getByTestId('regulator')).toBeVisible();
  await expect(page.getByTestId('app')).toBeHidden();

  await page.getByTestId('tab-phone').click();
  await expect(page.getByTestId('app')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Prototype for the finale');
  expect(errors).toEqual([]);
});

test('the seal verifies, the rule cards turn over, and there is no tamper control', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Verify the seal' }).click();
  await expect(page.locator('.sx-out')).toContainText('Seal intact');
  const card = page.getByRole('button', { name: /फ़ोन कब आया/ });
  await card.click();
  await expect(page.locator('.sx-card').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).not.toContainText(/tamper/i);
  await page.getByRole('button', { name: 'Show the route' }).click();
  expect(errors).toEqual([]);
});

test('on a narrow screen nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
