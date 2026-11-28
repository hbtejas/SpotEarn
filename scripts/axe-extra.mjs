import { launchBrowser, BASE_URL } from './browser.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const BASE = BASE_URL;
async function login(phone) {
  await fetch('http://localhost:4000/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
  const res = await fetch('http://localhost:4000/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '123456' }) });
  return res.json();
}
const browser = await launchBrowser({ headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  async function setAuth(auth) {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, auth);
  }
  async function run(name, url, action) {
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1200));
    if (action) { await action(); await new Promise((r) => setTimeout(r, 600)); }
    await page.addScriptTag({ path: axePath });
    const result = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }));
    console.log(`\n== ${name} == ${result.violations.length} violations`);
    for (const v of result.violations) {
      console.log(`[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`);
      for (const n of v.nodes.slice(0, 5)) console.log('  target:', n.target.join(' '), '|', n.failureSummary?.split('\n')[0]);
    }
  }
  const driver = await login('9123456789');
  const host = await login('9876543210');
  await setAuth(driver);
  await run('bookings', '/app/bookings');
  const mine = await (await fetch('http://localhost:4000/api/bookings/my', { headers: { Authorization: `Bearer ${driver.token}` } })).json();
  const active = mine.bookings?.find((b) => ['confirmed', 'checkedIn'].includes(b.status)) || mine.bookings?.[0];
  if (active) await run('booking detail', `/app/booking/${active._id}`);
  await run('search filters', '/app/search', async () => {
    const clicked = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('button')];
      const b = buttons.find((el) => /filters/i.test(el.getAttribute('aria-label') || el.textContent || ''));
      if (b) { b.click(); return true; } return false;
    });
    if (!clicked) console.log('filter button not found');
  });
  await setAuth(host);
  await run('add spot', '/app/host/add');
  await run('bulk spot', '/app/host/bulk');
  await run('profile', '/app/profile');
  const admin = await login('9000000000');
  await setAuth(admin);
  await run('admin approvals', '/admin', async () => {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((el) => /approvals/i.test(el.textContent || ''));
      if (b) b.click();
    });
  });
  await run('admin disputes', '/admin', async () => {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((el) => /disputes/i.test(el.textContent || ''));
      if (b) b.click();
    });
  });
  await run('admin users', '/admin', async () => {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((el) => /users/i.test(el.textContent || ''));
      if (b) b.click();
    });
  });
} finally { await browser.close(); }
