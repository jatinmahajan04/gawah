import { expect, test } from '@playwright/test';
import {
  EDIT_QUESTION,
  EXAMPLE,
  FILED_LINE,
  GREETING,
  LENDER,
  Q_DATETIME,
  Q_FAMILY,
  Q_LENDER,
  Q_PERIOD,
  Q_SAID,
  YESNO_HINT,
  app,
  exampleToConfirm,
  expectLastGawah,
  gawahLines,
  openDebug,
  ruleStatuses,
  say,
  store,
  waitListening,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await openDebug(page);
});

test('example sentence: one follow-up question, three rules broken, letter filed', async ({ page }) => {
  await say(page, 'greeting', EXAMPLE);
  await waitListening(page, 'ask-lender');
  await expectLastGawah(page, Q_LENDER);

  await say(page, 'ask-lender', LENDER);
  await waitListening(page, 'confirmLender');
  await expectLastGawah(page, `${LENDER}, सही?`);

  await say(page, 'confirmLender', 'हाँ');
  await waitListening(page, 'confirm');
  const readBack = (await gawahLines(page)).at(-1)!;
  expect(readBack).toContain('तीन नियमों');
  expect(readBack).toContain(LENDER);
  expect(readBack).toContain('भेज दूँ?');

  // Exactly one follow-up question; no time / agent's words / family questions.
  const lines = await gawahLines(page);
  expect(lines).toEqual([GREETING, Q_LENDER, `${LENDER}, सही?`, readBack]);
  for (const q of [Q_DATETIME, Q_SAID, Q_FAMILY, Q_PERIOD]) expect(lines.join('\n')).not.toContain(q);

  await say(page, 'confirm', 'हाँ');
  const letter = page.getByTestId('letter');
  await expect(letter).toBeVisible();
  await expect(app(page)).toHaveAttribute('data-flow', 'letter');
  expect(await ruleStatuses(letter)).toMatchObject({ 1: 'fail', 2: 'fail', 3: 'fail' });
  await expect(page.getByTestId('complaint-ref')).toHaveText(/^GW-\d{8}-001$/);
  await expect(page.getByTestId('complaint-status')).toHaveText('भेजी गई (डेमो)');
  await expect(letter).toContainText(LENDER);
  await expectLastGawah(page, FILED_LINE);

  const s = await store(page);
  expect(s.complaints).toHaveLength(1);
  expect(s.complaints[0].slots.lender).toBe(LENDER);
});

test('"10 बजे" alone asks सुबह या रात, and रात continues the flow', async ({ page }) => {
  await say(page, 'greeting', `${LENDER} के एजेंट ने कल 10 बजे फ़ोन करके धमकी दी`);
  await waitListening(page, 'askPeriod');
  await expectLastGawah(page, Q_PERIOD);

  await say(page, 'askPeriod', 'रात');
  await expect(app(page)).not.toHaveAttribute('data-state', 'askPeriod');
  await waitListening(page, 'confirmLender');
  await expectLastGawah(page, `${LENDER}, सही?`);
  expect((await gawahLines(page)).filter((l) => l === Q_PERIOD)).toHaveLength(1);

  // Walk on to the read-back: the time is now known as रात 10 बजे (rule 1 broken).
  await say(page, 'confirmLender', 'हाँ');
  await waitListening(page, 'ask-familyContacted');
  await say(page, 'ask-familyContacted', 'नहीं, किसी से बात नहीं की');
  await waitListening(page, 'confirm');
  const readBack = (await gawahLines(page)).at(-1)!;
  expect(readBack).toContain('रात 10 बजे');
  expect(readBack).toContain('दो नियमों');
});

test('"पता नहीं" at confirm does not file; "हाँ" then files', async ({ page }) => {
  await exampleToConfirm(page);
  const asked = (await gawahLines(page)).at(-1)!;

  await say(page, 'confirm', 'पता नहीं');
  await waitListening(page, 'confirm');
  const reasked = (await gawahLines(page)).at(-1)!;
  expect(reasked).toBe(`${YESNO_HINT} ${asked}`);
  await expect(page.getByTestId('letter')).toHaveCount(0);
  expect((await store(page)).complaints).toHaveLength(0);

  await say(page, 'confirm', 'हाँ');
  await expect(page.getByTestId('letter')).toBeVisible();
  expect((await store(page)).complaints).toHaveLength(1);
});

test('three non-answers at confirm: Gawah points to the screen once and shows हाँ / नहीं; tapping हाँ files', async ({ page }) => {
  await exampleToConfirm(page);
  await expect(page.getByTestId('btn-yes')).toHaveCount(0);

  await say(page, 'confirm', 'पता नहीं');
  await waitListening(page, 'confirm');
  await say(page, 'confirm', 'मालूम नहीं');
  await waitListening(page, 'confirm');
  await expect(page.getByTestId('btn-yes')).toHaveCount(0);

  await say(page, 'confirm', 'शायद');
  await waitListening(page, 'confirm');
  await expectLastGawah(page, 'स्क्रीन पर हाँ या नहीं दबाइए');
  await expect(page.getByTestId('btn-yes')).toBeVisible();
  await expect(page.getByTestId('btn-no')).toBeVisible();
  expect((await store(page)).complaints).toHaveLength(0);

  await page.getByTestId('btn-yes').click();
  await expect(page.getByTestId('letter')).toBeVisible();
  expect((await store(page)).complaints).toHaveLength(1);
});

test('"नहीं" at confirm asks what to change; a new lender is read back', async ({ page }) => {
  await exampleToConfirm(page);
  const NEW = 'मंगल फाइनेंस'; // made-up name

  await say(page, 'confirm', 'नहीं');
  await waitListening(page, 'editWhich');
  await expectLastGawah(page, EDIT_QUESTION);

  await say(page, 'editWhich', `कंपनी का नाम ${NEW} है`);
  await waitListening(page, 'confirmLender');
  await expectLastGawah(page, `${NEW}, सही?`);

  await say(page, 'confirmLender', 'हाँ');
  await waitListening(page, 'confirm');
  const readBack = (await gawahLines(page)).at(-1)!;
  expect(readBack).toContain(`${NEW} के एजेंट ने`);
  expect(readBack).not.toContain(LENDER);
  expect(readBack).toContain('तीन नियमों');

  await say(page, 'confirm', 'हाँ');
  await expect(page.getByTestId('letter')).toContainText(NEW);
  expect((await store(page)).complaints[0].slots.lender).toBe(NEW);
});

test('no rule broken: a plain "नहीं" to "फिर भी रिकॉर्ड सहेज दूँ?" ends without saving or looping', async ({ page }) => {
  await say(page, 'greeting', `${LENDER} के एजेंट ने कल सुबह 11 बजे फ़ोन करके कहा कि EMI जमा करो`);
  await say(page, 'confirmLender', 'हाँ');
  await say(page, 'ask-familyContacted', 'किसी से नहीं');
  await waitListening(page, 'confirm');
  expect((await gawahLines(page)).at(-1)).toContain('फिर भी रिकॉर्ड सहेज दूँ?');
  await say(page, 'confirm', 'नहीं');
  await expect(app(page)).toHaveAttribute('data-state', 'done');
  await expectLastGawah(page, 'ठीक है, रिकॉर्ड नहीं सहेजा।');
  expect((await gawahLines(page)).join('\n')).not.toContain(EDIT_QUESTION);
  expect((await store(page)).complaints).toHaveLength(0);
});
