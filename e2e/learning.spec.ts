import { expect, test } from '@playwright/test';

test('a reviewer approves a missed phrase on the regulator screen', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gawah:cases', JSON.stringify([{ at: '2026-12-13', said: 'तेरी ज़मीन छीन लूंगा', rules: 'none', ai: 'yes', her: 'yes' }]));
  });
  await page.goto('/?view=regulator');
  const panel = page.getByTestId('learn');
  await panel.getByRole('button', { name: 'ज़मीन' }).click();
  await panel.getByRole('button', { name: 'छीन' }).click();
  await panel.getByTestId('learn-approve').click();
  await expect(panel.getByTestId('learn-message')).toContainText('Learned "ज़मीन छीन"');
  await expect(panel.getByTestId('learn-learned')).toContainText('ज़मीन छीन');
});
