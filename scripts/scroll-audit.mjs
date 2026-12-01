import { launchBrowser, BASE_URL } from './browser.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const VIEWPORTS = [
  { width: 320, height: 740, isMobile: true, hasTouch: true, label: '320 mobile' },
  { width: 360, height: 800, isMobile: true, hasTouch: true, label: '360 mobile' },
  { width: 390, height: 844, isMobile: true, hasTouch: true, label: '390 mobile' },
  { width: 768, height: 1024, isMobile: true, hasTouch: true, label: '768 tablet' },
  { width: 1440, height: 900, label: '1440 desktop' },
];
const ANCHORS = ['how-it-works', 'calculator', 'live-map'];

const browser = await launchBrowser();
try {
  for (const viewport of VIEWPORTS) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewport(viewport);
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await sleep(1200);

    const state = () => page.evaluate(() => {
      const header = document.querySelector('header');
      return {
        scrollX: Math.round(window.scrollX),
        scrollY: Math.round(window.scrollY),
        headerTop: Math.round(header?.getBoundingClientRect().top ?? 999),
        headerBottom: Math.round(header?.getBoundingClientRect().bottom ?? 0),
        position: getComputedStyle(header || document.body).position,
        rootOverflowX: getComputedStyle(document.documentElement).overflowX,
        bodyOverflowX: getComputedStyle(document.body).overflowX,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    const initial = await state();
    const sceneTransform = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="diorama-scene"]')).transform);
    const prefersReducedMotion = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const sceneBefore = await sceneTransform();
    let sceneAnimated = false;
    const sceneDeadline = Date.now() + 2000;
    while (!prefersReducedMotion && Date.now() < sceneDeadline) {
      await sleep(200);
      if (await sceneTransform() !== sceneBefore) {
        sceneAnimated = true;
        break;
      }
    }
    const sceneAfter = await sceneTransform();

    const performance = await page.evaluate(async () => {
      const longTasks = [];
      const supportsLongTask = typeof PerformanceObserver !== 'undefined'
        && PerformanceObserver.supportedEntryTypes?.includes('longtask');
      const observer = supportsLongTask
        ? new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) longTasks.push(entry.duration);
        })
        : null;
      observer?.observe({ entryTypes: ['longtask'] });

      const frames = [];
      const maxY = Math.max(0, Math.min(1400, document.documentElement.scrollHeight - window.innerHeight));
      await new Promise((resolve) => {
        let count = 0;
        let last = performance.now();
        const tick = (now) => {
          if (count > 0) frames.push(now - last);
          last = now;
          count += 1;
          window.scrollTo(0, Math.round(maxY * (count / 72)));
          if (count < 72) requestAnimationFrame(tick);
          else setTimeout(resolve, 120);
        };
        requestAnimationFrame(tick);
      });
      observer?.disconnect();

      const sorted = [...frames].sort((a, b) => a - b);
      return {
        frames: frames.length,
        averageFrameMs: Number((frames.reduce((sum, ms) => sum + ms, 0) / frames.length).toFixed(2)),
        p95FrameMs: Number((sorted[Math.floor(sorted.length * 0.95)] || 0).toFixed(2)),
        maxFrameMs: Number((sorted[sorted.length - 1] || 0).toFixed(2)),
        framesOver50Ms: frames.filter((ms) => ms > 50).length,
        longTasks: longTasks.length,
        longestTaskMs: Number((longTasks.length ? Math.max(...longTasks) : 0).toFixed(2)),
      };
    });

    await page.evaluate(() => window.scrollTo(0, 900));
    await sleep(350);
    const scrolled = await state();

    let touchScene = null;
    if (viewport.hasTouch) {
      await page.evaluate(() => document.querySelector('[data-testid="parking-diorama"]')?.scrollIntoView({ block: 'center' }));
      await sleep(450);
      const before = await sceneTransform();
      await sleep(350);
      touchScene = { before, after: await sceneTransform() };
    }

    const anchors = {};
    for (const id of ANCHORS) {
      await page.evaluate((anchor) => document.querySelector(`a[href="#${anchor}"]`)?.click(), id);
      await sleep(900);
      anchors[id] = await page.evaluate((anchor) => {
        const header = document.querySelector('header');
        const target = document.getElementById(anchor);
        const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
        return {
          targetTop: Math.round(target?.getBoundingClientRect().top ?? 999),
          headerTop: Math.round(header?.getBoundingClientRect().top ?? 999),
          headerBottom: Math.round(headerBottom),
          scrollX: Math.round(window.scrollX),
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      }, id);
    }

    const offscreen = await page.evaluate(async () => {
      const selectors = [
        '[data-testid="parking-diorama"]',
        '[data-testid="diorama-earnings"]',
        '[data-testid="landing-marquee"]',
        '[data-testid="empty-window-hand"]',
        '[data-testid="parking-slot-scene"]',
      ];
      const read = () => {
        const running = [];
        const transforms = {};
        for (const selector of selectors) {
          const element = document.querySelector(selector);
          if (!element) continue;
          transforms[selector] = getComputedStyle(element).transform;
          for (const animation of element.getAnimations({ subtree: true })) {
            if (animation.playState === 'running') {
              running.push(`${selector}:${animation.animationName || 'unnamed'}`);
            }
          }
        }
        return { running: running.sort(), transforms };
      };
      const first = read();
      await new Promise((resolve) => setTimeout(resolve, 400));
      const second = read();
      const changed = Object.keys(first.transforms).filter((selector) => first.transforms[selector] !== second.transforms[selector]);
      return {
        running: [...new Set([...first.running, ...second.running])],
        changed,
      };
    });

    const failures = [];
    if (initial.headerTop < 0 || initial.headerTop > 80 || initial.position !== 'sticky') failures.push('header not initially sticky at top');
    if (initial.scrollX !== 0 || scrolled.scrollX !== 0) failures.push('page moved horizontally');
    if (scrolled.scrollY < 500) failures.push('page did not scroll');
    if (scrolled.headerTop !== 0 || scrolled.position !== 'sticky') failures.push('header not sticky after scroll');
    if ([initial, scrolled, ...Object.values(anchors)].some((entry) => entry.docOverflow > 0)) failures.push('horizontal document overflow');
    if (initial.rootOverflowX === 'hidden' || initial.bodyOverflowX === 'hidden') failures.push('overflow-x hidden creates a nested scroll container');
    for (const [id, anchor] of Object.entries(anchors)) {
      if (anchor.targetTop < anchor.headerBottom) failures.push(`#${id} lands under the sticky header`);
      if (anchor.targetTop > anchor.headerBottom + 160) failures.push(`#${id} did not settle near the sticky header`);
      if (anchor.headerTop !== 0) failures.push(`header left the top while scrolling to #${id}`);
      if (anchor.scrollX !== 0) failures.push(`horizontal drift while scrolling to #${id}`);
    }
    if (viewport.width >= 1024 && !prefersReducedMotion && !sceneAnimated) failures.push('3D scene did not animate while in view');
    if (viewport.width >= 1024 && prefersReducedMotion && sceneBefore !== sceneAfter) failures.push('3D scene ignored reduced motion');
    if (touchScene && touchScene.before !== touchScene.after) failures.push('3D scene kept animating on touch');
    if (offscreen.running.length) failures.push(`offscreen animations still running: ${offscreen.running.join(', ')}`);
    if (offscreen.changed.length) failures.push(`offscreen transforms changed: ${offscreen.changed.join(', ')}`);
    if (performance.longTasks > 2) failures.push(`repeated long tasks while scrolling (${performance.longTasks})`);
    if (performance.framesOver50Ms > 8) failures.push(`too many slow frames while scrolling (${performance.framesOver50Ms})`);
    if (errors.length) failures.push(`page errors: ${errors.join(', ')}`);

    console.log(`\n== scroll ${viewport.label} ==`);
    console.log(JSON.stringify({ initial, performance, scrolled, touchScene, anchors, offscreen, failures }, null, 2));
    if (failures.length) { console.log('SCROLL FAIL'); process.exitCode = 1; }
    else console.log('SCROLL PASS');
    await page.close();
  }
} finally {
  await browser.close();
}
