import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { createGalleryPortfolio } from '../fixtures/portfolio';

const scale = 2;
const phonePadding = 28;
// Keep every framed phone at 1:2 while allowing each screen to end on a complete row.
const phoneViewport = (width: number) => ({ width, height: 2 * (width + phonePadding) });

test.use({ deviceScaleFactor: scale });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T10:15:00.000Z'));
  await page.addInitScript((portfolio) => {
    localStorage.setItem('netnest.tracker.v1', JSON.stringify(portfolio));
  }, createGalleryPortfolio());
});

async function writeWebp(page: Page, name: string) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const { data } = await session.send('Page.captureScreenshot', {
    format: 'webp', quality: 92, captureBeyondViewport: true,
    clip: { x: 0, y: 0, ...page.viewportSize()!, scale },
  });
  await writeFile(`docs/${name}.webp`, Buffer.from(data, 'base64'));
  await session.detach();
}

// CI exercises these views without writing into the checkout. Only the
// explicit screenshot command replaces the documentation images.
async function capture(page: Page, name: string, frame?: 'desktop' | 'phone') {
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
  if (!frame) return writeWebp(page, name);

  // Frame the finished capture in a separate page so the app layout stays untouched.
  const screenshot = await page.screenshot({ scale: 'device', animations: 'disabled' });
  const { width, height } = page.viewportSize()!;
  const padding = frame === 'desktop' ? 60 : phonePadding;
  const preview = await page.context().newPage();
  await preview.setViewportSize({ width: width + 2 * padding, height: height + 2 * padding });
  await preview.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <main class="${frame}"><figure>
      <img width="${width}" height="${height}" src="data:image/png;base64,${screenshot.toString('base64')}">
    </figure></main>`);
  await preview.addStyleTag({ path: 'tests/browser/gallery.css' });
  await preview.evaluate(() => document.images[0].decode());
  await writeWebp(preview, name);
  await preview.close();
}

test('desktop portfolio in both themes and filtered transaction history', async ({ page }) => {
  await page.setViewportSize({ width: 1224, height: 762 });
  await page.goto('/');
  await expect(page.locator('.hero-balance')).toHaveText('$87,535.75');
  await expect(page.locator('.overview-panels')).toBeInViewport({ ratio: 1 });
  await capture(page, 'overview', 'desktop');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
  await capture(page, 'overview-dark', 'desktop');

  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await page.setViewportSize({ width: 1368, height: 1266 });
  await page.getByRole('button', { name: 'Transactions', exact: true }).click();
  await page.getByLabel('Transaction date range').selectOption('month');
  await expect(page.locator('button.transaction-grid')).toHaveCount(9);
  await expect(page.locator('.transaction-history')).toBeInViewport({ ratio: 1 });
  await capture(page, 'transactions');
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true });

  test('allocation by asset and a historical point on the one-year trend', async ({ page }) => {
    await page.setViewportSize(phoneViewport(448));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('.hero-balance')).toHaveText('$87,535.75');
    await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
    await page.getByLabel('Group allocation').selectOption('symbol');
    await expect(page.locator('.allocation-legend')).toContainText('Other assets');
    await capture(page, 'overview-mobile', 'phone');

    await page.setViewportSize(phoneViewport(442));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: 'View trend' }).click();
    await page.getByRole('button', { name: '1Y' }).click();
    await page.getByRole('button', { name: 'Previous point' }).click({ clickCount: 7 });
    await expect(page.locator('.selected-summary')).toContainText('September 1, 2026');
    await expect(page.locator('.selected-summary')).toBeInViewport({ ratio: 1 });
    await capture(page, 'trend-mobile', 'phone');
  });

  test('monthly expenses by category', async ({ page }) => {
    await page.setViewportSize(phoneViewport(430));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/#transactions');
    await page.getByLabel('Transaction date range').selectOption('month');
    await page.getByRole('button', { name: /Expenses by category/ }).click();
    await expect(page.locator('.checkpoint > strong')).toHaveText('$2,815.75');
    await expect(page.locator('.category-breakdown')).toBeInViewport({ ratio: 1 });
    await capture(page, 'expenses-mobile', 'phone');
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
    await page.getByLabel('Amount (USD)').fill('440');
    await page.getByLabel('Fee (USD, optional)').fill('2.50');
    await page.getByLabel('Description').fill('Ski trip');
    await page.getByLabel('Category', { exact: true }).selectOption('Savings');
    await page.getByRole('heading', { name: 'Add transaction' }).click();
    await expect(page.getByLabel('Received (EUR)')).toHaveValue('400');
    await capture(page, 'transfer-mobile');
  });
});
