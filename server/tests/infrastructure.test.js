const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, tokenFor } = require('./helpers');
const { app } = require('../src/index');
const { resolveJobScheduler } = require('../src/queue/mode');
const { snapshot, increment } = require('../src/logging');
const push = require('../src/services/push.service');
const { sanitize } = require('../src/middleware/sanitize');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

test('job scheduler resolves queue mode from config', () => {
  assert.equal(resolveJobScheduler({ runJobs: false, useQueue: true }), 'off');
  assert.equal(resolveJobScheduler({ runJobs: true, useQueue: false }), 'cron');
  assert.equal(resolveJobScheduler({ runJobs: true, useQueue: true }), 'bullmq');
});

test('web push is capability-gated without VAPID keys', async () => {
  const user = await makeUser();
  assert.equal(push.enabled(), false);
  assert.equal(push.capabilities().enabled, false);
  const response = await request(app).post('/api/push/subscribe')
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .send({ endpoint: 'https://push.example.test/subscription', keys: { p256dh: 'p256dh-key-value-long', auth: 'auth-secret-value' } });
  assert.equal(response.status, 503);
  assert.equal(await request(app).get('/api/push/capabilities').expect(200).then((r) => r.body.enabled), false);
});

test('Mongo operator and dotted keys are stripped recursively', () => {
  assert.deepEqual(sanitize({ phone: { $gt: '' }, profile: { 'a.b': 1, name: 'ok' }, list: [{ $ne: 1, keep: true }] }), { phone: {}, profile: { name: 'ok' }, list: [{ keep: true }] });
});

test('health exposes operational mode flags and structured counters', async () => {
  const before = snapshot()['http.requests'] || 0;
  increment('http.requests');
  assert.equal(snapshot()['http.requests'], before + 1);
  const response = await request(app).get('/api/health').expect(200);
  assert.equal(response.body.transactions, true);
  assert.equal(response.body.queueMode, 'cron');
  assert.equal(typeof response.body.paymentMode, 'string');
  assert.equal(typeof response.body.otpMode, 'string');
  assert.equal(typeof response.body.adminAuthMode, 'string');
  assert.equal(typeof response.body.pushEnabled, 'boolean');
});
