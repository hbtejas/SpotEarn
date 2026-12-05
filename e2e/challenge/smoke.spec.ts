import { expect, test } from '@playwright/test';

test('Bengaluru landing has a clear search action and no horizontal overflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByRole('link', { name: /find parking/i }).first()).toBeVisible();
  await expect(page.getByText('Bengaluru parking network')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('interface remains English-only and exposes careers', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('language-toggle')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /search/i }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /careers/i }).first()).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(/[\u0900-\u097F]/);
});

test('unavailable auth service is reported honestly instead of a raw function error', async ({ page }) => {
  await page.route('**/api/auth/send-otp', async (route) => {
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Requested function was not found' } }) });
  });
  await page.goto('/auth', { waitUntil: 'domcontentloaded' });
  await page.locator('#auth-phone').fill('9123456789');
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: /send otp/i }).click();
  await expect(page.getByRole('alert').filter({ hasText: /authentication service is not deployed/i })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: /requested function/i })).toHaveCount(0);
});

test('career page presents the first SDE internship and validates its form', async ({ page }) => {
  await page.goto('/careers', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /software development engineer intern/i })).toBeVisible();
  await page.getByRole('button', { name: /submit application/i }).click();
  await expect(page.getByText('Enter your full name.')).toBeVisible();
  await expect(page.locator('#career-name')).toBeFocused();
});

test('career application submits through the protected RPC and confirms', async ({ page }) => {
  await page.route('**/rest/v1/rpc/submit_career_application', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify('11111111-2222-3333-4444-555555555555') });
  });
  await page.goto('/careers', { waitUntil: 'domcontentloaded' });
  await page.locator('#career-name').fill('Asha Rao');
  await page.locator('#career-email').fill('asha@example.com');
  await page.locator('#career-resumeUrl').fill('https://example.com/resume.pdf');
  await page.locator('#career-motivation').fill('I want to build accessible products that solve real transportation problems for people in Bengaluru.');
  await page.locator('#career-consent').check();
  await page.getByRole('button', { name: /submit application/i }).click();
  await expect(page.getByRole('status')).toContainText('Application received');
});

test('inventory error is classified as a setup issue, not called empty', async ({ page }) => {
  await page.route('**/rest/v1/public_spots**', async (route) => {
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.public_spots' in the schema cache" }) });
  });
  await page.route('**/rest/v1/rpc/available_spots', async (route) => {
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.available_spots' }) });
  });
  await page.route('**/rest/v1/rpc/pilot_metrics', async (route) => {
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.pilot_metrics' }) });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Parking data setup required' })).toBeVisible();
  await expect(page.getByRole('button', { name: /retry loading spots/i })).toBeVisible();
  await expect(page.getByText(/no parking spots are listed yet/i)).toHaveCount(0);
});

test('populated inventory renders available spots on home and search', async ({ page }) => {
  await page.route('**/rest/v1/public_spots**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'spot-1', host_id: 'host-1', title: 'MG Road secure parking', city: 'Bengaluru', area: 'MG Road', lat: 12.975, lng: 77.605, photos: [], building_name: 'Metro Plaza', vehicle_types: ['sedan', 'suv'], price_per_hour_paise: 6000, price_per_day_paise: 30000, price_per_month_paise: 500000, amenities: ['Covered', 'CCTV'], is_listed: true, rating: 4.7, review_count: 12, capacity: 4, host_name: 'Riya' }]) });
  });
  await page.route('**/rest/v1/rpc/available_spots', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ spot_id: 'spot-1', available_slots: 2, is_available: true }]) });
  });
  await page.route('**/rest/v1/rpc/pilot_metrics', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total_spots: 1, hours_saved: 12, co2_saved_kg: 9, earnings_paid_paise: 15000 }) });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('MG Road secure parking').first()).toBeVisible();
  await page.goto('/search', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('MG Road secure parking').first()).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.locator('body')).toContainText(/live updates/i);
});
