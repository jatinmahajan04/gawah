import { expect, test } from '@playwright/test';
import { app, expectLastGawah, openDebug, say, store } from './helpers';

type Debug = { text(t: string): void; silence(): void; isListening(): boolean };

/** In live witness mode every typed line is a line heard on the call. */
async function heard(page: import('@playwright/test').Page, text: string) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { gawahDebug: Debug }).gawahDebug.isListening())).toBe(true);
  const before = await page.getByTestId('call-line').count();
  await page.evaluate((t) => (window as unknown as { gawahDebug: Debug }).gawahDebug.text(t), text);
  await expect(page.getByTestId('call-line')).toHaveCount(before + 1);
}

test('live witness: lines appear as heard, stop ends it, she confirms the agent line, and a sealed complaint is filed', async ({ page }) => {
  await openDebug(page);
  await page.getByTestId('nav-calls').click();
  await page.getByTestId('call-live').click();
  await expect(app(page)).toHaveAttribute('data-state', 'recording');
  await heard(page, 'हेलो, आपकी EMI बाकी है');
  await heard(page, 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे');
  await expect(page.getByTestId('witness-stop')).toBeVisible();
  await page.getByTestId('witness-stop').click();
  await expectLastGawah(page, 'क्या यह एजेंट ने कहा था?');
  await say(page, 'askWho', 'हाँ');
  await say(page, 'askLender', 'सवेरा फाइनेंस');
  await expectLastGawah(page, 'शिकायत भेज दूँ?');
  await say(page, 'offer', 'हाँ');
  await expectLastGawah(page, 'RBI लोकपाल को भेज दी गई');
  const st = await store(page);
  expect(st.complaints).toHaveLength(1);
  await expect(page.getByTestId('letter')).toContainText('हैश चेन');
});
