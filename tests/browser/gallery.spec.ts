import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { TrackerState } from '../../src/types';
import { createPortfolio } from '../fixtures/portfolio';

function galleryPortfolio(): TrackerState {
  const portfolio = createPortfolio();
  const values = [22450, 23800, 23520, 26100, 25400, 26870, 28700, 28000, 29900, 30870, 32150];
  portfolio.snapshots = values.map((amount, month) => ({
    id: `month-${month}`, date: new Date(Date.UTC(2025, month + 1, 0, 12)).toISOString(),
    label: 'Month end', amount, illiquid_amount: 0,
  }));
  portfolio.transactions = [
    { id: 'rent', date: '2026-01-01T09:00:00.000Z', status: 'pending', type: 'expense',
      category: 'Housing', description: 'Apartment rent', amount: 1250, rate: 1, holdingId: 'checking',
      repeat: { interval: 'monthly', day: 1 } },
    { id: 'market', date: '2025-12-17T17:45:00.000Z', status: 'posted', type: 'expense',
      category: 'Groceries', description: 'Farmers market', amount: 48.5, rate: 1, holdingId: 'checking' },
    { id: 'save', date: '2025-12-16T12:10:00.000Z', status: 'posted', type: 'transfer',
      category: 'Savings', description: 'Monthly savings', amount: 400, rate: 0.75, holdingId: 'everyday',
      toHoldingId: 'reserve', toAmount: 400 },
    { id: 'pay', date: '2025-12-15T09:00:00.000Z', status: 'posted', type: 'income',
      category: 'Salary', description: 'Paycheck', amount: 2200, rate: 1, holdingId: 'checking' },
    { id: 'train', date: '2025-12-12T08:15:00.000Z', status: 'posted', type: 'expense',
      category: 'Transport', description: 'Transit pass', amount: 120, rate: 0.75, holdingId: 'everyday' },
    { id: 'exchange', date: '2025-12-09T18:40:00.000Z', status: 'posted', type: 'transfer',
      category: 'Currency exchange', description: 'Holiday savings', amount: 330, rate: 1, holdingId: 'checking',
      toHoldingId: 'travel', toAmount: 300, fee: 1.5 },
    { id: 'freelance', date: '2025-12-05T11:30:00.000Z', status: 'posted', type: 'income',
      category: 'Freelance', description: 'Design project', amount: 500, rate: 1, holdingId: 'checking' },
  ];
  return portfolio;
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-12-18T10:15:00.000Z'));
  await page.addInitScript((portfolio) => {
    localStorage.setItem('netnest.tracker.v1', JSON.stringify(portfolio));
  }, galleryPortfolio());
});

// CI exercises these views without writing into the checkout. Only the
// explicit screenshot command replaces the documentation images.
async function capture(page: Page, name: string) {
  await expect(page.locator('.storage-warning')).toHaveCount(0);
  await expect(page.locator('ion-content.hydrated')).toBeVisible();
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
    await Promise.all(document.getAnimations().filter((animation) =>
      animation.effect?.getTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => {})));
  });
  expect(await page.locator('.page-shell').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  if (test.info().config.updateSnapshots !== 'all') return;

  const session = await page.context().newCDPSession(page);
  const viewport = page.viewportSize()!;
  const { data } = await session.send('Page.captureScreenshot', {
    format: 'webp', quality: 94, captureBeyondViewport: true,
    clip: { x: 0, y: 0, ...viewport, scale: 1 },
  });
  await writeFile(`docs/${name}.webp`, Buffer.from(data, 'base64'));
  await session.detach();
}

test('desktop portfolio and transaction history', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 880 });
  await page.goto('/');
  await expect(page.locator('.hero-balance')).toHaveText('$33,574.38');
  await capture(page, 'overview');
  await page.setViewportSize({ width: 1360, height: 1172 });
  await page.getByRole('button', { name: 'Transactions', exact: true }).click();
  await expect(page.locator('button.transaction-grid')).toHaveCount(7);
  await capture(page, 'transactions');
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  test('dark mode overview and trend', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('.hero-balance')).toHaveText('$33,574.38');
    await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
    await capture(page, 'overview-mobile');
    await page.getByRole('button', { name: 'View trend' }).click();
    await expect(page.getByRole('slider')).toBeVisible();
    await capture(page, 'trend-mobile');
  });

  test('a cross-currency transfer with a fee', async ({ page }) => {
    await page.goto('/#transactions');
    const presented = page.evaluate(() => new Promise<void>((resolve) => {
      document.addEventListener('ionModalDidPresent', () => resolve(), { once: true });
    }));
    await page.getByRole('button', { name: 'Transfer between holdings' }).click();
    await presented;
    await page.getByLabel('From holding').selectOption('checking');
    await page.getByLabel('To holding').selectOption('travel');
    await page.getByLabel('Amount (USD)').fill('330');
    await page.getByLabel('Fee (USD, optional)').fill('1.50');
    await page.getByLabel('Description').fill('Holiday savings');
    await page.getByLabel('Category', { exact: true }).selectOption('Savings');
    await page.getByRole('heading', { name: 'Add transaction' }).click();
    await expect(page.getByLabel('Received (EUR)')).toHaveValue('300');
    await capture(page, 'transfer-mobile');
  });
});
