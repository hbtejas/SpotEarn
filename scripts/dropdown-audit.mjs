import { launchBrowser, BASE_URL } from './browser.mjs';

const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await new Promise((resolve) => setTimeout(resolve, 1000));

  await page.click('#landing-city');
  await page.waitForSelector('[role="listbox"]');
  const menu = await page.evaluate(() => {
    const list = document.querySelector('[role="listbox"]');
    const trigger = document.querySelector('#landing-city');
    return {
      options: [...(list?.querySelectorAll('[role="option"]') || [])].map((option) => option.textContent.trim()),
      triggerWidth: trigger?.getBoundingClientRect().width || 0,
      menuWidth: list?.getBoundingClientRect().width || 0,
      expanded: trigger?.getAttribute('aria-expanded'),
    };
  });
  await page.click('[role="option"]:last-child');
  await new Promise((resolve) => setTimeout(resolve, 200));
  const selected = await page.$eval('#landing-city', (el) => el.textContent.trim());
  console.log('dropdown', JSON.stringify({ ...menu, selected }), 'errors', errors.length);
  if (menu.options.length !== 2 || selected !== 'Mumbai' || menu.menuWidth + 1 < menu.triggerWidth) {
    console.log('DROPDOWN FAIL');
    process.exitCode = 1;
  } else {
    console.log('DROPDOWN PASS');
  }
} finally {
  await browser.close();
}
