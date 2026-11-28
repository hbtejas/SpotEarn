import { launchBrowser, BASE_URL } from './browser.mjs';
const BASE = BASE_URL;
async function login(phone) {
  await fetch('http://localhost:4000/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
  return (await (await fetch('http://localhost:4000/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '123456' }) })).json());
}
const browser = await launchBrowser({ headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewport({ width: 1440, height: 1000 });
  const driver = await login('9123456789');
  const spots = await (await fetch('http://localhost:4000/api/spots/nearby?lat=12.9352&lng=77.6245&radius=25&availableNow=true&vehicleType=sedan')).json();
  const spot = spots.spots?.[0];
  if (!spot) throw new Error('no available spot');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, driver);
  await page.goto(`${BASE}/app/book/${spot._id}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /Hold spot/i.test(b.textContent)), { timeout: 20000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Hold spot/i.test(b.textContent))?.click());
  await page.waitForFunction(() => /Spot held for/.test(document.body.innerText), { timeout: 15000 });
  console.log('hold created from UI');
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Pay now/.test(b.textContent.trim())), { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^Pay now/.test(b.textContent.trim()))?.click());
  await page.waitForFunction(() => location.pathname.startsWith('/app/booking/'), { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1200));
  const pass = await page.evaluate(() => ({
    path: location.pathname,
    qr: !!document.querySelector('svg'),
    otp: /Gate OTP/i.test(document.body.innerText),
    verified: /Confirmed|Checked in/.test(document.body.innerText),
  }));
  console.log('payment pass', pass);
  console.log('errors', errors.length, errors.slice(0, 5));
} finally { await browser.close(); }
