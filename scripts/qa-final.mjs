import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve('.');
const serverDir = path.join(root, 'server');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, label, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 503) return;
    } catch {}
    await wait(500);
  }
  throw new Error(`timed out waiting for ${label} at ${url}`);
}

const server = spawn(process.execPath, ['src/index.js'], {
  cwd: serverDir,
  env: { ...process.env, NODE_ENV: 'development', PORT: '4000', AUTH_LIMIT_MAX: '1000', API_RATE_LIMIT: '100000', DEMO_VIEWERS: 'false', SEED_DEMO: 'true' },
  stdio: 'ignore',
});
const client = spawn(process.execPath, [viteBin, '--port', '5173', '--host'], {
  cwd: path.join(root, 'client'),
  env: { ...process.env, NODE_ENV: 'development' },
  stdio: 'ignore',
});

const checks = [
  ['server smoke', 'server/scripts/smoke.js'],
  ['double booking', 'server/scripts/conflict.js'],
  ['realtime/failure/early return', 'server/scripts/realtime.js'],
  ['monthly pass', 'server/scripts/monthly.js'],
  ['host/admin flows', 'server/scripts/host-admin.js'],
  ['hero audit', 'scripts/hero-audit.mjs'],
  ['scroll audit', 'scripts/scroll-audit.mjs'],
  ['dropdown audit', 'scripts/dropdown-audit.mjs'],
  ['ui smoke', 'scripts/ui-smoke.mjs'],
  ['booking UI', 'scripts/booking-ui.mjs'],
  ['axe core', 'scripts/axe-audit.mjs'],
  ['axe extra', 'scripts/axe-extra.mjs'],
  ['responsive audit', 'scripts/responsive-audit.mjs'],
  ['release config', 'scripts/release-check.mjs'],
];

let failed = 0;
try {
  await waitFor('http://localhost:4000/api/health', 'API');
  await waitFor('http://localhost:5173/', 'client');
  for (const [label, script] of checks) {
    console.log(`\n===== ${label} =====`);
    const result = spawnSync(process.execPath, [script], { cwd: root, stdio: 'inherit' });
    if (result.status !== 0) { failed++; console.error(`${label} FAILED`); }
  }
} catch (error) {
  failed++;
  console.error(error.message);
} finally {
  client.kill('SIGTERM');
  server.kill('SIGTERM');
}

console.log(`\nFULL QA: ${failed === 0 ? 'PASS' : `${failed} check(s) failed`}`);
process.exit(failed === 0 ? 0 : 1);
