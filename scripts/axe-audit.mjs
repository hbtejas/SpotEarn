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

  async function run(name, url) {
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1500));
    await page.addScriptTag({ path: axePath });
    const result = await page.evaluate(async () => {
      return await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
    });
    console.log(`\n== ${name} == ${result.violations.length} violations`);
    for (const v of result.violations) {
      console.log(`[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`);
      for (const n of v.nodes.slice(0, 4)) console.log('  target:', n.target.join(' '), '|', n.failureSummary?.split('\n')[0]);
    }
  }

  await run('landing', '/');
  await run('auth', '/auth');
  await run('guard', '/guard');
  const driver = await login('9123456789');
  await setAuth(driver);
  await run('search', '/app/search');
  const spots = await (await fetch('http://localhost:4000/api/spots/nearby?lat=12.9352&lng=77.6245&radius=25')).json();
  if (spots.spots?.[0]) {
    await run('spot', `/app/spot/${spots.spots[0]._id}`);
    await run('booking', `/app/book/${spots.spots[0]._id}`);
  }
  const host = await login('9876543210');
  await setAuth(host);
  await run('host', '/app/list');
  await run('earnings', '/app/earnings');
  const admin = await login('9000000000');
  await setAuth(admin);
  await run('admin', '/admin');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await run('landing mobile', '/');
  await run('auth mobile', '/auth');
  await setAuth(driver);
  await run('search mobile', '/app/search');
  if (spots.spots?.[0]) await run('spot mobile', `/app/spot/${spots.spots[0]._id}`);
  await setAuth(host);
  await run('host mobile', '/app/list');
} finally {
  await browser.close();
}
