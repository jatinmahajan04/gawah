import { expect, test } from '@playwright/test';
import { app, expectLastGawah, openDebug, say, store } from './helpers';

const EXAMPLE = 'कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।';

async function fileOne(page: import('@playwright/test').Page) {
  await openDebug(page);
  await say(page, 'greeting', EXAMPLE);
  await say(page, 'ask-lender', 'सवेरा फाइनेंस');
  await say(page, 'confirmLender', 'हाँ');
  await say(page, 'confirm', 'हाँ');
  await expectLastGawah(page, 'RBI लोकपाल को भेज दी गई');
}

test('withdrawing from the letter: original kept, status is a request, regulator gets a pressure alert and the seal still verifies', async ({ page, context }) => {
  await fileOne(page);
  await page.getByTestId('letter-amend').click();
  await say(page, 'amendWhat', 'रहने दीजिए, समझौता हो गया, शिकायत वापस लेनी है');
  await say(page, 'amendRead', 'हाँ');
  await expectLastGawah(page, 'RBI आपसे अपने नंबर से खुद बात करेगा');
  await expect(page.getByTestId('complaint-status')).toHaveText('वापसी का अनुरोध (RBI पुष्टि करेगा)');
  await expect(page.getByTestId('letter')).toContainText('घर आकर सबके सामने बेइज़्ज़ती करेंगे'); // original kept
  await expect(page.getByTestId('letter')).toContainText('शिकायत वापस लेने का अनुरोध');

  const s = await store(page);
  expect(s.complaints).toHaveLength(1);
  expect(s.complaints[0].status).toBe('भेजी गई (डेमो)');

  const reg = await context.newPage();
  await reg.goto('/?view=regulator');
  await expect(reg.getByTestId('reg-pressure')).toContainText('Withdrawal requested the same day as filing');
  const row = reg.getByTestId('reg-own-case');
  await expect(row.getByTestId('reg-flag')).toHaveText('Weakened after filing');
  await row.getByTestId('verify-seal').click();
  await expect(row.getByTestId('verify-seal')).toHaveText('Seal intact');
});

test('asking by voice: find a complaint by company and add to it from पूछिए', async ({ page }) => {
  await fileOne(page);
  await page.getByTestId('nav-ask').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'ask');
  await say(page, 'ask', 'सवेरा वाली शिकायत का क्या हुआ?');
  await expectLastGawah(page, 'आपकी आख़िरी शिकायत, नंबर GW');

  await page.getByTestId('nav-ask').click();
  await say(page, 'ask', 'मुझे शिकायत में कुछ जोड़ना है');
  await say(page, 'amendWhat', 'उसने मेरी सास को भी फ़ोन किया था');
  await say(page, 'amendRead', 'हाँ');
  await expectLastGawah(page, 'जोड़ दिया।');
});
