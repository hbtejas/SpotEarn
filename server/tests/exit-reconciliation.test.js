const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, makeSpot, tokenFor, futureRange } = require('./helpers');
const { app } = require('../src/index');
const { Organization, Building, City, GuardDevice, Booking, Payment, LedgerEntry, User } = require('../src/models');
const { hashDeviceKey } = require('../src/middleware/scope');
const { reconcile } = require('../src/services/reconciliation.service');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });
const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

async function scopedGuardFixture() {
  const org = await Organization.create({ name: 'Exit Org' });
  const city = await City.create({ name: `Exit City ${Date.now()}${Math.random()}`, timezone: 'Asia/Kolkata' });
  const host = await makeUser({ role: 'host' });
  const building = await Building.create({ organizationId: org._id, hostId: host._id, cityId: city._id, name: 'Exit Building', address: 'Exit address', location: { type: 'Point', coordinates: [77.62, 12.93] } });
  const driver = await makeUser({ walletBalance: 1000 });
  const spot = await makeSpot(host, { buildingId: building._id, organizationId: org._id });
  const deviceKey = `exit-device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await GuardDevice.create({ buildingId: building._id, organizationId: org._id, name: 'Exit Gate', deviceKeyHash: hashDeviceKey(deviceKey), status: 'active' });
  return { org, city, host, building, driver, spot, deviceKey };
}

test('guard exit verification is scoped, OTP-checked, idempotent, and does not settle funds', async () => {
  const a = await scopedGuardFixture();
  const b = await scopedGuardFixture();
  const bookingA = await Booking.create({ spotId: a.spot._id, driverId: a.driver._id, hostId: a.host._id, buildingId: a.building._id, organizationId: a.org._id, ...futureRange(2), type: 'hourly', status: 'checkedIn', qrToken: 'EXIT-A', gateOtp: '9876' });
  const bookingB = await Booking.create({ spotId: b.spot._id, driverId: b.driver._id, hostId: b.host._id, buildingId: b.building._id, organizationId: b.org._id, ...futureRange(2), type: 'hourly', status: 'checkedIn', qrToken: 'EXIT-B', gateOtp: '9876' });
  const wrongOtp = await request(app).post('/api/guard/exit').set('X-Guard-Device-Key', a.deviceKey).send({ qrToken: bookingA.qrToken, otp: '1111' });
  assert.equal(wrongOtp.status, 400);
  const wrongBuilding = await request(app).post('/api/guard/exit').set('X-Guard-Device-Key', a.deviceKey).send({ qrToken: bookingB.qrToken, otp: '9876' });
  assert.equal(wrongBuilding.status, 403);
  const success = await request(app).post('/api/guard/exit').set('X-Guard-Device-Key', a.deviceKey).send({ qrToken: bookingA.qrToken, otp: '9876', guardName: 'Gate Guard' });
  assert.equal(success.status, 200, JSON.stringify(success.body));
  assert.equal(success.body.verified, true);
  const stored = await Booking.findById(bookingA._id);
  assert.ok(stored.exitVerifiedAt);
  assert.equal(stored.status, 'checkedIn');
  assert.equal((await User.findById(a.driver._id)).walletBalancePaise, 100000);
  const duplicate = await request(app).post('/api/guard/exit').set('X-Guard-Device-Key', a.deviceKey).send({ qrToken: bookingA.qrToken, otp: '9876' });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
});

test('reconciliation reports booking, ledger, wallet, and pending-payment exceptions', async () => {
  const admin = await makeUser({ role: 'admin' });
  const host = await makeUser({ role: 'host' });
  const driver = await makeUser({ walletBalance: 1000 });
  const spot = await makeSpot(host);
  await Booking.create({ spotId: spot._id, driverId: driver._id, hostId: host._id, ...futureRange(2), type: 'hourly', status: 'hold', baseAmountPaise: 10000, commissionPaise: 1200, gstPaise: 216, totalAmountPaise: 20000 });
  await LedgerEntry.collection.insertOne({ transactionId: 'unbalanced-test', sequence: 0, account: 'escrow', debit: 10, debitPaise: 1000, credit: 0, creditPaise: 0, createdAt: new Date(), updatedAt: new Date() });
  await User.collection.updateOne({ _id: driver._id }, { $set: { walletBalancePaise: -1, walletBalance: -0.01 } });
  await Payment.collection.insertOne({ userId: driver._id, method: 'youpi', gateway: 'youpi', amount: 10, amountPaise: 1000, status: 'created', lifecycleStatus: 'OBSERVED', createdAt: new Date(Date.now() - 3600000), updatedAt: new Date() });

  const report = await reconcile({ pendingMinutes: 30 });
  assert.equal(report.ok, false);
  assert.equal(report.checks.bookingMismatches >= 1, true);
  assert.equal(report.checks.ledgerMismatches >= 1, true);
  assert.equal(report.checks.negativeWallets, 1);
  assert.equal(report.checks.pendingPayments >= 1, true);
  assert.equal(report.checks.observedPayments >= 1, true);

  const response = await request(app).get('/api/admin/finance/reconciliation').set(auth(admin));
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, false);
  const support = await makeUser({ role: 'support' });
  assert.equal((await request(app).get('/api/admin/finance/reconciliation').set(auth(support))).status, 403);
  assert.equal((await request(app).get('/api/admin/finance/risk').set(auth(admin))).status, 200);
  assert.equal((await request(app).get('/api/admin/finance/risk').set(auth(support))).status, 403);
});
