// M2 — Red-flag triage. Continues the origin case from 01-visit-token (she is RED 1001,
// waiting for the OPD nurse). Personas: triage nurse; caregiver reading the public board.
import { expect, seedIds, signIn, Taps, test } from './fixtures.ts';

test.describe.configure({ mode: 'serial' });

test('A5: the OPD nurse sends the origin case to Emergency in one tap', async ({ page }) => {
  await signIn(page, 'SONC triage 1', 'N201');
  await page.getByRole('button', { name: 'Queue' }).click();
  await page.getByTestId('queue').getByRole('button').first().click();
  await expect(page.getByTestId('visit-detail')).toContainText('RED1001');
  await page.getByRole('button', { name: /Send to Emergency/ }).click();
  await expect(page.getByRole('status')).toContainText('Sent to Emergency');
  await expect(page.getByTestId('visit-detail')).toContainText('Emergency');
});

test('B1–B2: Emergency triage card — red flags first, then RED with score 80', async ({ page }) => {
  await signIn(page, 'ED triage 1', 'N202');
  await page.getByRole('button', { name: 'Queue' }).click();
  await page.getByTestId('queue').getByRole('button').first().click();
  await page.getByRole('button', { name: /Triage card/ }).click();

  const flags = page.getByTestId('red-flags');
  await expect(flags).toContainText('SOS / admission referral from the hospital');
  const record = page.getByTestId('record');
  await expect(record).toContainText('Active cancer treatment');
  await expect(record).toContainText('Na⁺ 126');
  await expect(record).toContainText('Lactate 3.1');

  await page.getByLabel('Breaths / min').fill('22');
  await page.getByLabel('SpO₂ %').fill('95');
  await page.getByLabel('Systolic BP').fill('124');
  await page.getByLabel('Pulse / min').fill('98');
  await page.getByLabel('Temperature °C').fill('37.4');
  await page.getByLabel('Hard or swollen abdomen').check();
  await page.getByLabel('Keeps vomiting').check();
  await page.getByRole('button', { name: 'Save triage' }).click();

  const result = page.getByTestId('triage-result');
  await expect(result).toContainText('RED1001');
  await expect(page.getByTestId('news2')).toHaveText('4');
  await expect(page.getByTestId('score')).toHaveText('80');
  await expect(page.getByTestId('result-reasons')).toContainText(
    'Cancer treatment with acute abdomen',
  );
});

test('B3: the public board shows RED 1001 with no name, fairness text in three languages', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('hta.lang', 'en'));
  await page.goto(`/board/${seedIds().dept['ED']}`);
  const row = page.getByTestId('board-row').first();
  await expect(row).toContainText('RED1001');
  await expect(row).toContainText('Waiting for doctor');
  await expect(page.getByTestId('fairness').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('board')).not.toContainText('Origin Case');
});

test('B4: the tier cannot be lowered to GREEN without a reason', async ({ page }) => {
  await signIn(page, 'ED triage 1', 'N202');
  await page.getByRole('button', { name: 'Queue' }).click();
  await page.getByTestId('queue').getByRole('button').first().click();
  await page.getByLabel('Change tier').selectOption('GREEN');
  await page.getByRole('button', { name: 'Confirm tier change' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'reason' })).toBeVisible();
  await expect(page.getByTestId('visit-detail')).toContainText('RED1001');
});

test('triage with normal findings fits the tap budget (<= 12)', async ({ page }) => {
  // A clerk sends a patient who "looks unwell" to the nurse.
  await signIn(page, 'SONC counter 1', 'C101');
  await page.getByLabel('UHID, phone or name').fill('SYN-0000005');
  await page.keyboard.press('Enter');
  await page.locator('role=list[name="results"] >> role=button').click();
  await page.getByLabel('Looks unwell').check();
  await page.locator('main >> role=button[name="Issue token"]').click();
  await expect(page.getByTestId('issue-result')).toContainText('Waiting for nurse');

  await signIn(page, 'SONC triage 1', 'N201');
  await page.getByRole('button', { name: 'Queue' }).click();
  await page
    .getByTestId('queue')
    .getByRole('button')
    .filter({ hasText: 'Waiting for nurse' })
    .first()
    .click();

  const taps = new Taps(page);
  await taps.click('role=button[name=/Triage card/]');
  await taps.fill('role=textbox[name="Breaths / min"]', '16');
  await taps.fill('role=textbox[name="SpO₂ %"]', '98');
  await taps.fill('role=textbox[name="Systolic BP"]', '126');
  await taps.fill('role=textbox[name="Pulse / min"]', '76');
  await taps.fill('role=textbox[name="Temperature °C"]', '36.8');
  await taps.click('role=button[name="Save triage"]');
  await expect(page.getByTestId('triage-result')).toContainText('GREEN');
  expect(taps.count).toBeLessThanOrEqual(12); // Section 9 tap budget
});
