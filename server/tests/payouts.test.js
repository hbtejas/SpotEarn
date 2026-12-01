const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, tokenFor } = require('./helpers');
const { app } = require('../src/index');
const { Payout, User, LedgerEntry } = require('../src/models');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

async function requestPayout(host, amount = 100, extra = {}) {
  return request(app).post('/api/host/payouts').set(auth(host)).send({ amount, upiId: 'host@upi', ...extra });
}

test('payout request is idempotent and blocks a second open request', async () => {
  const host = await makeUser({ role: 'host', walletBalance: 500 });
  const first = await requestPayout(host, 100, {});
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const second = await requestPayout(host, 100);
  assert.equal(second.status, 409);
  assert.equal((await User.findById(host._id)).walletBalancePaise, 40000);

  const keyed = await request(app).post('/api/host/payouts').set(auth(host)).set('Idempotency-Key', 'payout-key-1').send({ amount: 100, upiId: 'host@upi' });
  assert.equal(keyed.status, 409);
  assert.equal((await User.findById(host._id)).walletBalancePaise, 40000);
});

test('approved payout settles with a balanced ledger and UTR', async () => {
  const host = await makeUser({ role: 'host', walletBalance: 500 });
  const admin = await makeUser({ role: 'admin' });
  const created = await requestPayout(host);
  const payoutId = created.body.payout._id;
  assert.equal((await request(app).get('/api/admin/payouts').set(auth(admin))).status, 200);
  const approved = await request(app).patch(`/api/admin/payouts/${payoutId}/approve`).set(auth(admin)).send({ providerRef: 'batch-1' });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.payout.status, 'approved');
  const paid = await request(app).patch(`/api/admin/payouts/${payoutId}/paid`).set(auth(admin)).send({ utr: 'UTR123456' });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.payout.status, 'paid');
  assert.equal(paid.body.payout.utr, 'UTR123456');
  assert.equal((await User.findById(host._id)).walletBalancePaise, 40000);
  const entries = await LedgerEntry.find({ payoutId });
  const debits = entries.reduce((sum, entry) => sum + entry.debitPaise, 0);
  const credits = entries.reduce((sum, entry) => sum + entry.creditPaise, 0);
  assert.equal(debits, credits);
});

test('rejected payout refunds the wallet exactly once and rolls back on failure', async () => {
  const host = await makeUser({ role: 'host', walletBalance: 500 });
  const admin = await makeUser({ role: 'admin' });
  const created = await requestPayout(host);
  const payoutId = created.body.payout._id;
  await request(app).patch(`/api/admin/payouts/${payoutId}/approve`).set(auth(admin)).send({});
  assert.equal((await User.findById(host._id)).walletBalancePaise, 40000);

  process.env.SPOTEARN_FAIL_STAGE = 'payout:reverse';
  let failed;
  try {
    failed = await request(app).patch(`/api/admin/payouts/${payoutId}/reject`).set(auth(admin)).send({ reason: 'bank mismatch' });
  } finally {
    delete process.env.SPOTEARN_FAIL_STAGE;
  }
  assert.equal(failed.status, 500, JSON.stringify(failed.body));
  assert.equal((await User.findById(host._id)).walletBalancePaise, 40000);
  assert.equal((await Payout.findById(payoutId)).status, 'approved');

  const rejected = await request(app).patch(`/api/admin/payouts/${payoutId}/reject`).set(auth(admin)).send({ reason: 'bank mismatch' });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body.payout.status, 'rejected');
  assert.equal((await User.findById(host._id)).walletBalancePaise, 50000);
  const second = await request(app).patch(`/api/admin/payouts/${payoutId}/reject`).set(auth(admin)).send({ reason: 'again' });
  assert.equal(second.status, 200);
  assert.equal((await User.findById(host._id)).walletBalancePaise, 50000);
  const entries = await LedgerEntry.find({ payoutId });
  assert.equal(entries.reduce((sum, entry) => sum + entry.debitPaise, 0), entries.reduce((sum, entry) => sum + entry.creditPaise, 0));
});

test('payout validation, minimum, permissions, and idempotency keys', async () => {
  const host = await makeUser({ role: 'host', walletBalance: 500 });
  const support = await makeUser({ role: 'support' });
  assert.equal((await requestPayout(host, 50)).status, 400);
  const badUpi = await request(app).post('/api/host/payouts').set(auth(host)).send({ amount: 100, upiId: 'nope' });
  assert.equal(badUpi.status, 400);
  assert.equal((await request(app).get('/api/admin/payouts').set(auth(support))).status, 403);

  const one = await request(app).post('/api/host/payouts').set(auth(host)).set('Idempotency-Key', 'stable-key').send({ amount: 100, upiId: 'host@upi' });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  const two = await request(app).post('/api/host/payouts').set(auth(host)).set('Idempotency-Key', 'stable-key').send({ amount: 100, upiId: 'host@upi' });
  assert.equal(two.status, 200);
  assert.equal(two.body.payout._id, one.body.payout._id);
  assert.equal((await User.findById(host._id)).walletBalancePaise, 40000);
  assert.equal(await Payout.countDocuments({ hostId: host._id }), 1);
});
