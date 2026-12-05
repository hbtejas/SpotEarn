import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';

const envPath = path.resolve('server/.env');
const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const kept = existing
  .split(/\r?\n/)
  .filter((line) => !line.startsWith('WEB_PUSH_PUBLIC_KEY=') && !line.startsWith('WEB_PUSH_PRIVATE_KEY=') && !line.startsWith('WEB_PUSH_SUBJECT='))
  .join('\n')
  .replace(/\s+$/, '');
const keys = webpush.generateVAPIDKeys();
const next = [
  kept,
  `WEB_PUSH_PUBLIC_KEY=${keys.publicKey}`,
  `WEB_PUSH_PRIVATE_KEY=${keys.privateKey}`,
  'WEB_PUSH_SUBJECT=mailto:ops@spotearn.local',
  '',
].filter(Boolean).join('\n');
fs.writeFileSync(envPath, next);
console.log(`[vapid] wrote local keys to ${envPath}`);
console.log(`[vapid] public key: ${keys.publicKey}`);
