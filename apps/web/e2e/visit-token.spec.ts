// M1 — Unified Visit Token (P-02). Persona: registration clerk.
import { expect, signIn, Taps, test } from './fixtures.ts';

test.describe('issue a visit token at the OPD counter', () => {
  test('A1: origin case — RED from the record, slip printed within the tap budget', async ({
    page,
  }) => {
    await signIn(page, 'SONC counter 1', 'C101');

    // Search (scan or type) is not counted; the budget starts once results show.
    await page.getByLabel('UHID, phone or name').fill('SYN-0000001');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('list', { name: 'results' })).toBeVisible();

    const taps = new Taps(page);
    await taps.click('role=list[name="results"] >> role=button');
    await taps.check('text=Consent given');
    await taps.click('main >> role=button[name="Issue token"]');
    await expect(page.getByTestId('issue-result')).toBeVisible();
    await taps.click('role=button[name=/Print slip/]');

    expect(taps.count).toBeLessThanOrEqual(4); // Section 9 tap budget
    expect(
      await page.evaluate(() => (window as unknown as { __printed: string[] }).__printed),
    ).toEqual(['slip']);

    // Tier shown as colour + icon + word + number, with the reason in plain words.
    const result = page.getByTestId('issue-result');
    await expect(result).toContainText('RED');
    await expect(result).toContainText('Waiting for nurse');
    await expect(page.getByTestId('tier-reasons')).toContainText(
      'SOS / admission referral from the hospital',
    );
    await expect(page.getByRole('alert').filter({ hasText: 'Emergency' })).toBeVisible();

    // The slip: big token number, QR, in the patient's language (Odia); no name.
    const slip = page.getByTestId('token-slip').first();
    await expect(slip.getByTestId('slip-token-number')).toHaveText('1001');
    await expect(slip).toHaveAttribute('lang', 'or');
    await expect(slip.locator('svg')).toBeVisible();
    await expect(slip).not.toContainText('Origin Case');
    await expect(slip).not.toContainText('SYN-0000001');
  });

  test('A4: routine chemotherapy goes straight to the doctor queue as GREEN', async ({ page }) => {
    await signIn(page, 'SONC counter 1', 'C101');
    await page.getByLabel('UHID, phone or name').fill('SYN-0000003');
    await page.keyboard.press('Enter');
    await page.locator('role=list[name="results"] >> role=button').click();
    await page.locator('main >> role=button[name="Issue token"]').click();
    const result = page.getByTestId('issue-result');
    await expect(result).toContainText('GREEN');
    await expect(result).toContainText('Waiting for doctor');
    await expect(result).toContainText('If the patient seems unwell, send them to the nurse.');
  });

  test('registering the same patient again reprints the same token', async ({ page }) => {
    await signIn(page, 'SONC counter 1', 'C101');
    await page.getByLabel('UHID, phone or name').fill('SYN-0000001');
    await page.keyboard.press('Enter');
    await page.locator('role=list[name="results"] >> role=button').click();
    await page.locator('main >> role=button[name="Issue token"]').click();
    await expect(page.getByRole('status')).toContainText('Already has a token today');
    await expect(page.getByTestId('slip-token-number').first()).toHaveText('1001');
  });

  test('a nurse scans the slip and sees the same visit', async ({ page }) => {
    await signIn(page, 'SONC triage 1', 'N201');
    await page.getByRole('button', { name: 'Queue' }).click();
    await page.getByTestId('queue').getByRole('button').first().click();
    const detail = page.getByTestId('visit-detail');
    await expect(detail).toContainText('RED1001');
    await expect(detail).toContainText('Origin Case (synthetic)');
    await detail.getByText('History').click();
    await expect(detail).toContainText('RED from the hospital record');
    await expect(detail).not.toContainText('RECORD_RED');
  });

  test('"Print blank form" prints the paper counter log', async ({ page }) => {
    await signIn(page, 'SONC counter 1', 'C101');
    await page.getByRole('button', { name: 'Print blank form' }).click();
    expect(
      await page.evaluate(() => (window as unknown as { __printed: string[] }).__printed),
    ).toEqual(['form']);
  });
});
