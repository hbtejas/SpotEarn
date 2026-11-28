import { launchBrowser, BASE_URL } from './browser.mjs';
const BASE = BASE_URL;
const browser = await launchBrowser({ headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  for (const viewport of [
    { width: 390, height: 844, isMobile: true, hasTouch: true, label: 'mobile' },
    { width: 1440, height: 900, label: 'desktop' },
  ]) {
    const page = await browser.newPage();
    const bad = [];
    const errors = [];
    page.on('response', (res) => { if (res.status() >= 400) bad.push(`${res.status()} ${res.url()}`); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewport(viewport);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1800));

    const result = await page.evaluate(() => {
      const visible = (el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom <= window.innerHeight && rect.top >= 0;
      };
      const allButtons = [...document.querySelectorAll('button')];
      const searchButton = allButtons.find((b) => /Search parking/i.test(b.textContent || ''));
      const primaryButtons = [...document.querySelectorAll('.btn-primary')].filter(visible);
      const diorama = document.querySelector('[data-testid="parking-diorama"]');
      const languageControls = [...document.querySelectorAll('[aria-label="Language"]')];
      return {
        devanagari: /[\u0900-\u097F]/.test(document.body.innerText),
        languageControls: languageControls.length,
        h1Count: document.querySelectorAll('h1').length,
        searchButtonFound: !!searchButton,
        searchButtonBottom: searchButton ? Math.round(searchButton.getBoundingClientRect().bottom) : null,
        viewportHeight: window.innerHeight,
        visiblePrimaryButtons: primaryButtons.map((b) => b.textContent.trim().slice(0, 40)),
        dioramaPresent: !!diorama,
        dioramaHeight: diorama ? Math.round(diorama.getBoundingClientRect().height) : 0,
        logoInHeader: !!document.querySelector('a[aria-label="SpotEarn home"] svg'),
        faviconHref: document.querySelector('link[rel="icon"][type="image/svg+xml"]')?.getAttribute('href') || null,
        faviconIcoHref: document.querySelector('link[rel="shortcut icon"]')?.getAttribute('href') || null,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    console.log(`\n== hero ${viewport.label} ==`);
    console.log(JSON.stringify(result, null, 2));
    const failures = [];
    if (result.devanagari) failures.push('Devanagari text present');
    if (result.languageControls) failures.push('language control present');
    if (result.h1Count !== 1) failures.push(`expected 1 h1, got ${result.h1Count}`);
    if (!result.searchButtonFound) failures.push('Search parking button not found');
    if (result.searchButtonBottom === null || result.searchButtonBottom > result.viewportHeight) failures.push('Search CTA not above the fold');
    if (result.visiblePrimaryButtons.length !== 1) failures.push(`expected 1 visible primary CTA, got ${result.visiblePrimaryButtons.length}`);
    if (!result.dioramaPresent || result.dioramaHeight < 300) failures.push('3D diorama missing or too small');
    if (!result.logoInHeader) failures.push('logo mark missing from header');
    if (!result.faviconHref?.startsWith('/favicon.svg')) failures.push(`unexpected favicon: ${result.faviconHref}`);
    if (!result.faviconIcoHref?.startsWith('/favicon.ico')) failures.push(`missing favicon.ico fallback: ${result.faviconIcoHref}`);
    if (result.docOverflow > 0) failures.push(`document overflow ${result.docOverflow}`);
    if (bad.length) failures.push(`failed requests: ${bad.join(', ')}`);
    if (errors.length) failures.push(`console errors: ${errors.join(', ')}`);
    if (failures.length) { console.log('FAIL:', failures.join(' | ')); process.exitCode = 1; }
    else console.log('PASS');
    await page.close();
  }
} finally {
  await browser.close();
}
