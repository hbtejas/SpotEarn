import { spawn } from 'node:child_process';
import path from 'node:path';

const serverDir = path.resolve('server');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkProductionFailsFast() {
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: serverDir,
    env: { ...process.env, NODE_ENV: 'production', MONGODB_URI: '', JWT_SECRET: '', CLIENT_ORIGIN: '' },
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d.toString(); });
  child.stderr.on('data', (d) => { output += d.toString(); });
  const code = await new Promise((resolve) => child.on('close', resolve));
  if (code === 0 || !output.includes('invalid production configuration')) {
    throw new Error(`production fail-fast check failed (code ${code}): ${output.slice(0, 400)}`);
  }
  console.log('production fail-fast OK');
}

async function checkBlankSeed() {
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: serverDir,
    env: { ...process.env, NODE_ENV: 'development', SEED_DEMO: 'false', DEMO_VIEWERS: 'false', PORT: '4100', MONGODB_URI: '' },
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d.toString(); });
  child.stderr.on('data', (d) => { output += d.toString(); });
  try {
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch('http://localhost:4100/api/health');
        if (res.ok) { healthy = true; break; }
      } catch {}
      await wait(500);
    }
    if (!healthy) throw new Error(`server never became healthy: ${output.slice(0, 500)}`);
    const health = await (await fetch('http://localhost:4100/api/health')).json();
    if (health.seedMode !== false || health.demoViewers !== false) throw new Error(`unexpected health flags: ${JSON.stringify(health)}`);
    const nearby = await (await fetch('http://localhost:4100/api/spots/nearby?lat=12.9352&lng=77.6245&radius=25')).json();
    if ((nearby.spots || []).length !== 0) throw new Error(`SEED_DEMO=false still returned ${nearby.spots.length} spots`);
    console.log('blank seed + health flags OK');
  } finally {
    child.kill('SIGTERM');
  }
}

await checkProductionFailsFast();
await checkBlankSeed();
console.log('RELEASE CONFIG CHECKS OK');
