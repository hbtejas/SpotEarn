import fs from 'node:fs';
import path from 'node:path';
import * as chromeLauncher from 'chrome-launcher';
import { resolveChromePath } from './browser.mjs';

const url = process.env.LIGHTHOUSE_URL || 'http://localhost:5173/';
let lighthouse;
try {
  lighthouse = (await import('lighthouse')).default;
} catch {
  console.error('[lighthouse] not installed. Run: npm install -D lighthouse');
  process.exit(2);
}

const chrome = await chromeLauncher.launch({
  chromePath: resolveChromePath(),
  chromeFlags: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage'],
});

let runnerResult;
try {
  runnerResult = await lighthouse(url, {
    logLevel: 'error',
    output: 'json',
    port: chrome.port,
  });
} finally {
  await chrome.kill();
}

const reportDir = path.resolve('reports');
fs.mkdirSync(reportDir, { recursive: true });
const reportPath = path.join(reportDir, 'lighthouse.json');
fs.writeFileSync(reportPath, runnerResult.report);

const categories = runnerResult.lhr.categories;
console.log(JSON.stringify(Object.fromEntries(Object.entries(categories).map(([key, value]) => [key, Math.round(value.score * 100)])), null, 2));
console.log(`[lighthouse] report written to ${reportPath}`);
