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

test('tamper test: changing words, re-sealing, or editing the letter all show Tampered; undo restores Seal intact', async ({ page, context }) => {
  await openDebug(page);
  await say(page, 'greeting', 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।');
  await say(page, 'ask-lender', 'सवेरा फाइनेंस');
  await say(page, 'confirmLender', 'हाँ');
  await say(page, 'confirm', 'हाँ');
  await expectLastGawah(page, 'RBI लोकपाल को भेज दी गई');

  const reg = await context.newPage();
  await reg.goto('/?view=regulator');
  const row = reg.getByTestId('reg-own-case');
  const seal = row.getByTestId('verify-seal');
  const detail = row.getByTestId('seal-detail');
  await expect(row.getByTestId('receipt-code')).toContainText('Receipt');

  await seal.click();
  await expect(seal).toHaveText('Seal intact');
  await expect(detail).toContainText("Matches the regulator's receipt");

  const cases: [string, string][] = [
    ['tamper-word', 'Changed at item'],
    ['tamper-reseal', 'Rewritten and re-sealed'],
    ['tamper-letter', 'Letter edited after filing'],
  ];
  for (const [button, reason] of cases) {
    await reg.getByTestId(button).click();
    await expect(seal).toHaveText('Verify seal'); // old verdict cleared once the complaint changed
    await seal.click();
    await expect(seal).toHaveText('Tampered');
    await expect(detail).toContainText(reason);
    await reg.getByTestId('tamper-undo').click();
    await expect(seal).toHaveText('Verify seal');
    await seal.click();
    await expect(seal).toHaveText('Seal intact');
  }
});
