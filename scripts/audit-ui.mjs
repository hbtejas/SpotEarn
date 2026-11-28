import { launchBrowser, BASE_URL } from './browser.mjs';

const BASE = BASE_URL;
async function login(phone) {
  await fetch('http://localhost:4000/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
  const res = await fetch('http://localhost:4000/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '123456' }) });
  return res.json();
}
function parseColor(value) {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map((v) => Number(v.trim()));
  return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
}
function luminance({ r, g, b }) {
  const s = [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
}
function ratio(a, b) {
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const browser = await launchBrowser({ headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  const page = await browser.newPage();
  const bad = [];
  const errors = [];
  page.on('response', (res) => { if (res.status() >= 400) bad.push(`${res.status()} ${res.url()}`); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.setViewport({ width: 1440, height: 1000 });

  async function audit(name, url) {
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1600));
    const result = await page.evaluate(() => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
      };
      const white = { r: 255, g: 255, b: 255 };
      const badText = [];
      const smallGreen = [];
      const overflowing = [];
      for (const el of document.querySelectorAll('body *')) {
        if (!visible(el)) continue;
        const style = getComputedStyle(el);
        const color = style.color;
        const bg = style.backgroundColor;
        if (el.children.length === 0 && el.textContent.trim().length > 1) {
          const c = color.match(/rgba?\(([^)]+)\)/);
          const b = bg.match(/rgba?\(([^)]+)\)/);
          if (c && b) {
            const cc = c[1].split(',').map(Number);
            const bb = b[1].split(',').map(Number);
            if ((cc[0] > 245 && cc[1] > 245 && cc[2] > 245) && (bb[0] > 245 && bb[1] > 245 && bb[2] > 245)) {
              badText.push(el.tagName + ':' + el.textContent.trim().slice(0, 40));
            }
          }
          if (cc2Green(color) && parseFloat(style.fontSize) < 19) smallGreen.push(el.textContent.trim().slice(0, 40));
        }
        if (el.scrollWidth > el.clientWidth + 2 && style.overflowX === 'visible') overflowing.push(`${el.tagName}.${String(el.className).slice(0, 60)} ${el.scrollWidth}/${el.clientWidth}`);
      }
      function cc2Green(value) {
        const m = value.match(/rgba?\(([^)]+)\)/);
        if (!m) return false;
        const [r, g, b] = m[1].split(',').map(Number);
        return r < 70 && g > 120 && g < 200 && b < 90;
      }
      const primaries = [...document.querySelectorAll('.btn-primary')].filter(visible).map((el) => el.textContent.trim().slice(0, 40));
      const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).filter((v, i, a) => a.indexOf(v) === i);
      return {
        title: document.title,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        bodyColor: getComputedStyle(document.body).color,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        badText: badText.slice(0, 15),
        smallGreen: smallGreen.slice(0, 15),
        overflowing: overflowing.slice(0, 12),
        primaries,
        fonts,
        images: [...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src).slice(0, 8),
      };
    });
    console.log(`\n== ${name} ==`);
    console.log(JSON.stringify(result, null, 2));
  }

  await audit('landing desktop', '/');
  await audit('auth desktop', '/auth');
  await audit('guard desktop', '/guard');
  const driver = await login('9123456789');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, driver);
  await audit('search desktop', '/app/search');
  const spots = await (await fetch('http://localhost:4000/api/spots/nearby?lat=12.9352&lng=77.6245&radius=25')).json();
  if (spots.spots?.[0]) await audit('spot desktop', `/app/spot/${spots.spots[0]._id}`);
  const host = await login('9876543210');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, host);
  await audit('host desktop', '/app/list');
  await audit('earnings desktop', '/app/earnings');
  const admin = await login('9000000000');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, admin);
  await audit('admin desktop', '/admin');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await audit('landing mobile', '/');
  await audit('auth mobile', '/auth');
  await audit('guard mobile', '/guard');
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, driver);
  await audit('search mobile', '/app/search');
  if (spots.spots?.[0]) await audit('spot mobile', `/app/spot/${spots.spots[0]._id}`);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, host);
  await audit('host mobile', '/app/list');
  await audit('earnings mobile', '/app/earnings');

  console.log('\n== failed requests ==');
  console.log([...new Set(bad)].join('\n'));
  console.log('\n== runtime errors ==');
  console.log([...new Set(errors)].join('\n'));
} finally {
  await browser.close();
}
