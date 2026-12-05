import fs from 'node:fs';
import crypto from 'node:crypto';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/youpi-webhook-send.mjs <payload.json>');
  process.exit(1);
}
const secret = process.env.YOUPI_WEBHOOK_SECRET;
if (!secret) {
  console.error('YOUPI_WEBHOOK_SECRET is required');
  process.exit(1);
}
const raw = fs.readFileSync(file, 'utf8');
const payload = JSON.parse(raw);
const timestamp = Date.now();
const signature = `sha256=${crypto.createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex')}`;
const base = process.env.BASE_URL || 'http://localhost:4000';
const response = await fetch(`${base}/api/payments/youpi/webhook`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Gateway-Delivery-Id': payload.deliveryId || crypto.randomUUID(),
    'X-Gateway-Timestamp': String(timestamp),
    'X-Gateway-Signature-V2': signature,
  },
  body: raw,
});
console.log(response.status, await response.text());
