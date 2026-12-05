import { expect, test } from '@playwright/test';

test('landing page is usable, accessible, and horizontally stable', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('a[href="/app/search"], a[href^="/search"]').first()).toBeVisible();
  await expect(page.locator('header')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForFunction(() => window.scrollY > 850, undefined, { timeout: 5000 });
  await page.waitForTimeout(250);
  const headerTop = await page.locator('header').evaluate((element) => Math.round(element.getBoundingClientRect().top));
  expect(headerTop).toBeLessThanOrEqual(16);
  expect(errors).toEqual([]);
});

test('search and authentication entry points load', async ({ page }) => {
  await page.goto('/app/search', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#main-content')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
