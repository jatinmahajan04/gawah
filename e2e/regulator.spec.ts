import { expect, test } from '@playwright/test';
import { expectLastGawah, openDebug, say } from './helpers';

test('a complaint filed by voice arrives in the regulator view, and its evidence seal verifies', async ({ page, context }) => {
  await openDebug(page);
  await say(page, 'greeting', 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।');
  await say(page, 'ask-lender', 'सवेरा फाइनेंस');
  await say(page, 'confirmLender', 'हाँ');
  await say(page, 'confirm', 'हाँ');
  await expectLastGawah(page, 'RBI लोकपाल को भेज दी गई');

  const reg = await context.newPage();
  await reg.goto('/?view=regulator');
  await expect(reg.getByTestId('reg-own-case')).toHaveCount(1);
  await expect(reg.getByTestId('reg-own-case')).toContainText('Tier 1');
  await reg.getByTestId('reg-own-case').getByTestId('verify-seal').click();
  await expect(reg.getByTestId('reg-own-case').getByTestId('verify-seal')).toHaveText('Seal intact');
  await expect(reg.getByTestId('reg-alerts')).toBeVisible();
});

