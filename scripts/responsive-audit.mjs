import { launchBrowser, BASE_URL } from './browser.mjs';
const BASE = BASE_URL;
async function login(phone) {
  await fetch('http://localhost:4000/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
  const res = await fetch('http://localhost:4000/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '123456' }) });
  return res.json();
}
const browser = await launchBrowser({ headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  const page = await browser.newPage();
  async function setAuth(auth) {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, auth);
  }
  const driver = await login('9123456789');
  const host = await login('9876543210');
  const admin = await login('9000000000');
  const spots = await (await fetch('http://localhost:4000/api/spots/nearby?lat=12.9352&lng=77.6245&radius=25')).json();
  const spotId = spots.spots?.[0]?._id;
  const bookings = await (await fetch('http://localhost:4000/api/bookings/my', { headers: { Authorization: `Bearer ${driver.token}` } })).json();
  const bookingId = bookings.bookings?.[0]?._id;

  const routes = [
    ['landing', '/', null],
    ['auth', '/auth', null],
    ['guard', '/guard', null],
    ['search', '/app/search', driver],
    ['spot', spotId ? `/app/spot/${spotId}` : null, driver],
    ['booking', spotId ? `/app/book/${spotId}` : null, driver],
    ['bookings', '/app/bookings', driver],
    ['booking detail', bookingId ? `/app/booking/${bookingId}` : null, driver],
    ['booking chat', bookingId ? `/app/chat/${bookingId}` : null, driver],
    ['host', '/app/list', host],
    ['add spot', '/app/host/add', host],
    ['bulk', '/app/host/bulk', host],
    ['earnings', '/app/earnings', host],
    ['profile', '/app/profile', host],
    ['admin', '/admin', admin],
  ];

  for (const width of [320, 360, 390, 768, 1440]) {
    await page.setViewport({ width, height: 900, isMobile: width < 768, hasTouch: width < 768 });
    for (const [name, url, auth] of routes) {
      if (!url) continue;
      if (auth) await setAuth(auth);
      else { await page.goto(BASE, { waitUntil: 'domcontentloaded' }); await page.evaluate(() => localStorage.clear()); }
      await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
      await new Promise((r) => setTimeout(r, 900));
      const result = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const docOverflow = document.documentElement.scrollWidth - vw;
        const offenders = [];
        for (const el of document.querySelectorAll('body *')) {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          if (['none', 'hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (el.closest('.leaflet-container') || el.classList.contains('leaflet-marker-icon')) continue;
          if (el.getAttribute('class')?.includes('[perspective:900px]')) continue;
          if (r.right > vw + 2 || r.left < -2) {
            offenders.push(`${el.tagName}.${String(el.className).slice(0, 50)} rect=${Math.round(r.left)},${Math.round(r.right)} vw=${vw} text=${el.textContent.trim().slice(0, 30)}`);
          }
        }
        return { docOverflow, offenders: offenders.slice(0, 8) };
      });
      if (result.docOverflow > 0 || result.offenders.length) {
        console.log(`\n${width}px ${name}: docOverflow=${result.docOverflow}`);
        for (const o of result.offenders) console.log('  ', o);
      }
    }
  }
} finally { await browser.close(); }
