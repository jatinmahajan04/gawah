import { expect, test } from '@playwright/test';

test('one link holds both sides: the real app and the real regulator desk, as two tabs, with no prototype banner', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('has a witness');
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

test('the seal section verifies, and the hour can be changed from the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Verify the seal' }).click();
  await expect(page.locator('.sx-out')).toContainText('Seal intact');
  const hour = page.getByRole('slider', { name: 'Drag to change the hour of the call' });
  await hour.focus();
  await hour.press('Home');
  await expect(page.locator('#hour-en')).toHaveText('Breaks RBI’s call-hours rule');
  await hour.press('PageUp');
  await hour.press('PageUp');
  await hour.press('PageUp');
  await hour.press('PageUp');
  await expect(page.locator('#hour-en')).toHaveText('Within RBI’s hours');
});

test('on a narrow screen nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
