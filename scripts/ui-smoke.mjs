import { launchBrowser, BASE_URL } from './browser.mjs';
const BASE = BASE_URL;
const browser = await launchBrowser({ headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewport({ width: 1440, height: 1000 });

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.type('#landing-area', 'Koramangala');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => location.pathname === '/auth');
  console.log('guest quick search ->', new URL(page.url()).pathname + new URL(page.url()).search);
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Driver · Arjun')), { timeout: 15000 });

  const demo = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Driver · Arjun')));
  await demo.asElement().click();
  await page.waitForFunction(() => location.pathname === '/app/search', { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1500));
  const searchState = await page.evaluate(() => ({ url: location.pathname + location.search, body: document.body.innerText.includes('Planning for') }));
  console.log('post-login search', searchState);

  const filterButton = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => /filters/i.test(b.getAttribute('aria-label') || b.textContent || '')));
  await filterButton.asElement().click();
  await page.waitForSelector('[role="dialog"]');
  const apply = await page.evaluateHandle(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Apply'));
  await apply.asElement().click();
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
  console.log('filters open/apply OK');

  const hasHindiUi = await page.evaluate(() => /[\u0900-\u097F]/.test(document.body.innerText));
  if (hasHindiUi) throw new Error('Hindi text still present in the UI');
  console.log('language toggle removed');

  const spotLink = await page.$('a[aria-label^="View "]');
  if (spotLink) {
    const href = await page.evaluate((el) => el.getAttribute('href'), spotLink);
    await spotLink.click();
    await page.waitForFunction((expected) => location.pathname === expected.split('?')[0], {}, href);
    await new Promise((r) => setTimeout(r, 1200));
    const book = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => /Book this spot/i.test(b.textContent)));
    if (book.asElement()) {
      await book.asElement().click();
      await page.waitForFunction(() => location.pathname.startsWith('/app/book/'), { timeout: 10000 });
      console.log('spot -> booking OK', new URL(page.url()).pathname);
      const hold = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => /Hold spot/i.test(b.textContent)));
      if (hold.asElement()) {
        await hold.asElement().click();
        await page.waitForFunction(() => /Spot held for/.test(document.body.innerText), { timeout: 10000 });
        console.log('hold created OK');
      }
    }
  }

  const host = await (async () => {
    await fetch('http://localhost:4000/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '9876543210' }) });
    return (await (await fetch('http://localhost:4000/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '9876543210', otp: '123456' }) })).json());
  })();
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => { localStorage.setItem('spotearn_token', token); localStorage.setItem('spotearn_user', JSON.stringify(user)); }, host);
  await page.goto(BASE + '/app/list', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[role="switch"]', { timeout: 10000 });
  const before = await page.$eval('[role="switch"]', (el) => el.getAttribute('aria-checked'));
  await page.click('[role="switch"]');
  await new Promise((r) => setTimeout(r, 1000));
  const after = await page.$eval('[role="switch"]', (el) => el.getAttribute('aria-checked'));
  console.log('host toggle', before, '->', after);
  await page.click('[role="switch"]');
  await new Promise((r) => setTimeout(r, 800));

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(BASE + '/app/search', { waitUntil: 'domcontentloaded' });
  await new Promise((r) => setTimeout(r, 800));
  const bottomNav = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
    return nav ? { display: getComputedStyle(nav).display, links: nav.querySelectorAll('a').length } : null;
  });
  console.log('mobile bottom nav', bottomNav);
  await page.evaluate(() => [...document.querySelectorAll('nav[aria-label="Mobile navigation"] a')].find((a) => /Bookings/i.test(a.textContent))?.click());
  await page.waitForFunction(() => location.pathname === '/app/bookings');
  console.log('mobile nav bookings OK');

  console.log('errors', errors.length, errors.slice(0, 5));
} finally { await browser.close(); }
