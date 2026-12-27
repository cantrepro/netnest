import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { createPortfolio } from '../fixtures/portfolio';

async function addHolding(page: Page, name: string, balance: string) {
  const form = page.getByRole('form', { name: 'Add holding' });
  await form.getByLabel('Account or holding name').fill(name);
  await form.getByLabel('Balance', { exact: true }).fill(balance);
  await form.getByRole('button', { name: 'Add holding' }).click();
  await expect(form).toBeHidden();
}

test('first-run controls fit on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Add your first holding' });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'View trend' })).toHaveCount(0);
  await page.getByLabel('Portfolio base currency').selectOption('NZD');
  await page.reload();
  await expect(page.getByLabel('Portfolio base currency')).toHaveValue('NZD');
  await start.click({ trial: true });
  await page.getByRole('button', { name: 'Restore a backup in Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Data and backups' })).toBeVisible();
});

test('a fresh portfolio works without a network connection to quote providers', async ({ page }) => {
  const external: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    external.push(url.hostname);
    return route.abort();
  });

  await page.goto('/');
  await expect(page.locator('.hero-balance')).toHaveText('$0.00');
  await page.getByLabel('Portfolio base currency').selectOption('EUR');
  await page.getByRole('button', { name: 'Add your first holding' }).click();
  await addHolding(page, 'Wallet', '20');
  await page.getByRole('button', { name: 'Add holding' }).click();
  await addHolding(page, 'Checking', '500');
  await expect(page.locator('.hero-balance')).toHaveText('€520.00');
  await page.getByRole('button', { name: 'Save snapshot' }).click();
  await page.getByRole('button', { name: 'Transactions', exact: true }).click();
  await page.getByRole('button', { name: 'Transfer between holdings' }).click();
  await page.getByLabel('To holding').selectOption({ label: 'Wallet · EUR' });
  await page.getByLabel('Amount (EUR)').fill('50');
  await page.getByLabel('Fee (EUR, optional)').fill('1.5');
  await page.getByRole('button', { name: 'Save transfer' }).click();
  await expect(page.locator('.checkpoint > strong')).toHaveText('-€1.50');
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export results as CSV' }).click();
  expect(await readFile(await (await csv).path(), 'utf8')).toContain('"Checking","EUR",50,"Wallet","EUR",50,1.5');
  await page.getByRole('button', { name: 'Overview' }).click();
  await page.reload();
  await expect(page.locator('.hero-balance')).toHaveText('€518.50');
  await expect(page.locator('.top-holdings')).toContainText('448.5 EUR');
  await expect(page.locator('.top-holdings')).toContainText('70 EUR');
  await page.getByRole('button', { name: 'View trend' }).click();
  await page.getByRole('button', { name: 'Previous point' }).click();
  await expect(page.locator('.selected-summary')).toContainText('€520.00');
  expect(external).toEqual([]);
});

test('JSON backup, clear and restore require confirmation and preserve recorded balances', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add your first holding' }).click();
  await addHolding(page, 'Checking', '250');
  await page.getByRole('button', { name: 'Settings' }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export backup/ }).click();
  const backup = await downloaded;
  expect(backup.suggestedFilename()).toMatch(/^netnest-backup-.*\.json$/);
  const original = JSON.parse(await readFile(await backup.path(), 'utf8'));
  expect(original.state.holdings).toMatchObject([{ name: 'Checking', balance: 250 }]);

  const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('netnest.tracker.v1')!));
  const clear = page.getByRole('button', { name: /Clear local data/ });
  await clear.click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('ion-alert:visible')).toBeHidden();
  expect(await data()).toEqual(original.state);
  await clear.click();
  await page.getByRole('button', { name: 'Clear data', exact: true }).click();
  await expect(page.locator('ion-alert:visible')).toBeHidden();
  expect((await data()).holdings).toEqual([]);

  const file = page.getByLabel('Backup file');
  await file.setInputFiles(await backup.path());
  await expect(page.locator('ion-alert:visible')).toContainText('1 holding');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('ion-alert:visible')).toBeHidden();
  expect((await data()).holdings).toEqual([]);
  await file.setInputFiles(await backup.path());
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('ion-alert:visible')).toBeHidden();
  await page.reload();
  await expect(clear).toBeVisible();
  expect(await data()).toEqual(original.state);
});

test('mobile privacy mode persists and masks the chart and transaction view', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript((portfolio) => {
    if (!localStorage.length) localStorage.setItem('netnest.tracker.v1', JSON.stringify(portfolio));
  }, createPortfolio());
  await page.goto('/');
  await page.getByRole('button', { name: 'Hide balances' }).click();
  await page.reload();
  await expect(page.locator('.hero-balance')).toHaveText('••••••');
  await page.getByRole('button', { name: 'View trend' }).click();
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', /••••/);
  await page.getByRole('button', { name: 'Back to Overview' }).click();
  await page.getByRole('button', { name: 'Transactions', exact: true }).click();
  await expect(page.locator('.checkpoint > strong')).toHaveText('••••••');
  await expect(page.getByRole('button', { name: 'Export results as CSV' })).toHaveCount(0);
});
