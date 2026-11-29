import { expect, test, type Page } from '@playwright/test';
import { FILED_LINE, LENDER, app, expectLastGawah, gawahLines, openDebug, ruleStatuses, say, silence, store, waitListening } from './helpers';

const CALL_B_TEXT = 'पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।';

/** Open the call list and play one call; she stays silent when the agent speaks. */
async function playCall(page: Page, sc: 'A' | 'B' | 'C'): Promise<void> {
  await page.getByTestId('nav-calls').click();
  await expect(app(page)).toHaveAttribute('data-state', 'pick');
  await page.getByTestId(`call-${sc}`).click();
  await expect(page.getByTestId('incall')).toBeVisible();
  await silence(page, 'reply');
  await expect(page.getByTestId('call-status')).toHaveText('कॉल खत्म');
}

test.beforeEach(async ({ page }) => {
  await openDebug(page);
});

test('call A (11 am, EMI reminder) breaks no rule', async ({ page }) => {
  await playCall(page, 'A');
  await expect(app(page)).toHaveAttribute('data-state', 'done');
  const call = page.getByTestId('incall');
  expect(await ruleStatuses(call)).toMatchObject({ 1: 'pass', 2: 'pass', 3: 'pass' });
  await expectLastGawah(page, 'इस कॉल में RBI का कोई नियम नहीं टूटा।');
  await expect(page.getByTestId('call-back')).toBeVisible();
  expect((await store(page)).complaints).toHaveLength(0);
  expect((await store(page)).calls).toHaveLength(1);
});

test('call B (9:15 pm, humiliation threat) breaks rules 1 and 2; हाँ files with the call as evidence', async ({ page }) => {
  await playCall(page, 'B');
  await waitListening(page, 'offer');
  const call = page.getByTestId('incall');
  expect(await ruleStatuses(call)).toMatchObject({ 1: 'fail', 2: 'fail', 3: 'pass' });
  const offer = (await gawahLines(page)).at(-1)!;
  expect(offer).toContain('इस कॉल में RBI के दो नियम टूटे');
  expect(offer).toContain('शाम 7 बजे के बाद फ़ोन');
  expect(offer).toContain('धमकी और बेइज़्ज़ती की बात');
  expect(offer).not.toContain('घरवालों');
  expect(offer).toContain('शिकायत भेज दूँ?');
  await expect(page.getByTestId('lender-line')).toHaveCount(1);
  await expect(page.getByTestId('call-line').filter({ hasText: CALL_B_TEXT })).toHaveCount(1);

  await say(page, 'offer', 'हाँ');
  const letter = page.getByTestId('letter');
  await expect(letter).toBeVisible();
  expect(await ruleStatuses(letter)).toMatchObject({ 1: 'fail', 2: 'fail', 3: 'pass' });
  // The recorded call transcript is in the letter as evidence.
  await expect(letter).toContainText(CALL_B_TEXT);
  await expect(letter).toContainText('यह कॉल ग्राहक की ओर से गवाह द्वारा रिकॉर्ड की जा रही है।');
  await expect(letter).toContainText(LENDER);
  await expectLastGawah(page, FILED_LINE);
  const s = await store(page);
  expect(s.complaints).toHaveLength(1);
  expect(s.complaints[0].status).toBe('भेजी गई (डेमो)');
});

test('call C (2 pm, tell the brother) breaks rule 3 only', async ({ page }) => {
  await playCall(page, 'C');
  await waitListening(page, 'offer');
  const call = page.getByTestId('incall');
  expect(await ruleStatuses(call)).toMatchObject({ 1: 'pass', 2: 'pass', 3: 'fail' });
  const offer = (await gawahLines(page)).at(-1)!;
  expect(offer).toContain('इस कॉल में RBI का एक नियम टूटा: घरवालों को बताने की धमकी।');
  expect(offer).toContain('शिकायत भेज दूँ?');

  await say(page, 'offer', 'नहीं');
  await expectLastGawah(page, 'ठीक है, शिकायत नहीं भेजी।');
  expect((await store(page)).complaints).toHaveLength(0);
});
