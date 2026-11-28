import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, BASE_URL } from './browser.mjs';

const OUT = path.resolve('shots');
fs.mkdirSync(OUT, { recursive: true });
const BASE = BASE_URL;

async function login(phone) {
  await fetch('http://localhost:4000/api/auth/send-otp', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }),
  });
  const res = await fetch('http://localhost:4000/api/auth/verify-otp', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '123456' }),
  });
  return res.json();
}

async function setAuth(page, auth) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem('spotearn_token', token);
    localStorage.setItem('spotearn_user', JSON.stringify(user));
  }, auth);
}

async function shot(page, url, name) {
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
  await new Promise((r) => setTimeout(r, 1400));
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('shot', name);
}

const browser = await launchBrowser({
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await shot(page, '/', 'landing-desktop');
  await shot(page, '/auth', 'auth-desktop');
  await shot(page, '/guard', 'guard-desktop');

  const driver = await login('9123456789');
  await setAuth(page, driver);
  const spots = await (await fetch('http://localhost:4000/api/spots/nearby?lat=12.9352&lng=77.6245&radius=25')).json();
  const spotId = spots.spots?.[0]?._id;
  await shot(page, '/app/search', 'search-desktop');
  if (spotId) {
    await shot(page, `/app/spot/${spotId}`, 'spot-desktop');
    await shot(page, `/app/book/${spotId}?date=2026-12-01&time=10%3A00&hours=4`, 'booking-desktop');
  }

  const host = await login('9876543210');
  await setAuth(page, host);
  await shot(page, '/app/list', 'host-desktop');
  await shot(page, '/app/earnings', 'earnings-desktop');

  const admin = await login('9000000000');
  await setAuth(page, admin);
  await shot(page, '/admin', 'admin-desktop');

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await shot(page, '/', 'landing-mobile');
  await page.evaluate(() => localStorage.removeItem('spotearn_token'));
  await shot(page, '/auth', 'auth-mobile');
  await setAuth(page, driver);
  await shot(page, '/app/search', 'search-mobile');
  if (spotId) await shot(page, `/app/spot/${spotId}`, 'spot-mobile');
  await setAuth(page, host);
  await shot(page, '/app/list', 'host-mobile');

  console.log('console errors:', errors.length);
  for (const error of errors.slice(0, 20)) console.log('ERR:', error.slice(0, 300));
} finally {
  await browser.close();
}
