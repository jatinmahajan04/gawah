import { expect, test } from '@playwright/test';

test('one link holds both sides: the real app and the real regulator desk, as two tabs, with no prototype banner', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('she just talks', { ignoreCase: true });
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

test('the seal verifies and breaks when a word is changed, and the rule cards turn over', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Verify the seal' }).click();
  await expect(page.locator('.sx-out')).toContainText('Seal intact');
  const card = page.getByRole('button', { name: /फ़ोन कब आया/ });
  await card.click();
  await expect(page.locator('.sx-card').first()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Change her words' }).click();
  await expect(page.locator('.sx-out')).toContainText('Seal broken');
  await page.getByRole('button', { name: 'Restore her words' }).click();
  await expect(page.locator('.sx-out')).not.toContainText('broken');
  await page.getByRole('button', { name: 'Show the route' }).click();
  expect(errors).toEqual([]);
});

test('on a narrow screen nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
