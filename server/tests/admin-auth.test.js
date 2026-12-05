const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, tokenFor, config } = require('./helpers');
const { app } = require('../src/index');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

test('legacy admin auth remains available and rejects non-admin sessions', async () => {
  const admin = await makeUser({ role: 'admin' });
  const driver = await makeUser();
  const capabilities = await request(app).get('/api/admin/auth/config').expect(200);
  assert.equal(capabilities.body.mode, 'legacy');
  assert.equal((await request(app).get('/api/admin/auth/session').set(auth(admin))).status, 200);
  assert.equal((await request(app).get('/api/admin/auth/session').set(auth(driver))).status, 403);
  assert.equal((await request(app).get('/api/admin/stats').set(auth(driver))).status, 403);
});

test('OIDC mode fails closed when issuer configuration is missing', async () => {
  const original = { ...config.adminAuth };
  config.adminAuth.mode = 'oidc';
  try {
    assert.equal((await request(app).get('/api/admin/auth/login')).status, 503);
    assert.equal((await request(app).get('/api/admin/auth/session')).status, 503);
  } finally {
    Object.assign(config.adminAuth, original);
  }
});
