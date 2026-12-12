import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';
import * as data from '../../../seed/data.ts';

interface SeedIds {
  dept: Record<string, string>;
  staff: Record<string, string>;
  device: Record<string, string>;
  patient: Record<string, string>;
}

export const seedIds = (): SeedIds =>
  JSON.parse(readFileSync(join(import.meta.dirname, '.seed.json'), 'utf8')) as SeedIds;

/**
 * Counts staff interactions (clicks, checks, key presses) so tap budgets can be asserted
 * (MASTER_PROMPT Section 9). Typing a search term counts as the search itself, not a tap.
 */
export class Taps {
  count = 0;
  constructor(private readonly page: Page) {}
  async click(selector: Parameters<Page['click']>[0]) {
    this.count++;
    await this.page.click(selector);
  }
  async fill(selector: string, value: string) {
    this.count++;
    await this.page.fill(selector, value);
  }
  async check(selector: string) {
    this.count++;
    await this.page.check(selector);
  }
}

/** Pair the browser with a seeded device and unlock with a seeded staff PIN. */
export async function signIn(page: Page, deviceLabel: string, staffCode: string) {
  const ids = seedIds();
  const device = data.devices.find((d) => d.label === deviceLabel)!;
  const staff = data.staff.find((s) => s.staffCode === staffCode)!;
  await page.addInitScript(
    ([id, secret]) => {
      localStorage.setItem('hta.device', JSON.stringify({ id, secret }));
      localStorage.setItem('hta.lang', 'en');
      // Record print calls instead of opening the print dialog.
      (window as unknown as { __printed: string[] }).__printed = [];
      window.print = () =>
        (window as unknown as { __printed: string[] }).__printed.push(
          document.body.dataset.print ?? '',
        );
    },
    [ids.device[deviceLabel]!, device.devSecret],
  );
  await page.goto('/');
  await page.getByLabel('Staff code').fill(staffCode);
  await page.getByLabel('PIN').fill(staff.pin!);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
}

export const test = base;
export { expect };
