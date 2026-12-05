const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, makeSpot, tokenFor, futureRange } = require('./helpers');
const { app } = require('../src/index');
const { Booking, Payment, User, LedgerEntry, Payout, Dispute } = require('../src/models');
const { moneyBreakdownPaise } = require('../src/money');
const { processNoShow, chargeOverstay } = require('../src/services/booking.service');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

function auth(token) { return { Authorization: `Bearer ${token}` }; }
const paise = (value) => Math.round(value * 100);

async function makeHold(driver, host, overrides = {}) {
  const spot = await makeSpot(host, overrides.spot);
  const hold = await request(app).post('/api/bookings/hold').set(auth(tokenFor(driver))).send({
    spotId: String(spot._id),
    ...futureRange(2),
    type: 'hourly',
  });
  assert.equal(hold.status, 200, JSON.stringify(hold.body));
  return { spot, booking: hold.body.booking };
}

test('concurrent confirmation debits and fulfils exactly once', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host', walletBalance: 0 });
  const { booking } = await makeHold(driver, host);
  const stored = await Booking.findById(booking._id);
  const totalPaise = stored.totalAmountPaise;

  const [first, second] = await Promise.all([
    request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: booking._id, method: 'wallet' }),
    request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: booking._id, method: 'wallet' }),
  ]);
  assert.ok(first.status < 500, JSON.stringify(first.body));
  assert.ok(second.status < 500, JSON.stringify(second.body));
  assert.ok(first.status === 200 || second.status === 200);

  const afterDriver = await User.findById(driver._id);
  assert.equal(afterDriver.walletBalancePaise, 100000 - totalPaise);
  assert.equal(await Payment.countDocuments({ bookingId: booking._id, status: 'escrow' }), 1);
  const entries = await LedgerEntry.find({ transactionId: `booking-confirm:${booking._id}` });
  assert.equal(entries.reduce((sum, entry) => sum + entry.debitPaise, 0), totalPaise);
  assert.equal(entries.reduce((sum, entry) => sum + entry.creditPaise, 0), totalPaise);
});

test('confirmation rollback leaves no partial wallet, payment, booking, or ledger state', async () => {
  for (const stage of ['confirm:wallet', 'confirm:payment', 'confirm:ledger']) {
    const driver = await makeUser({ walletBalance: 1000 });
    const host = await makeUser({ role: 'host', walletBalance: 0 });
    const { booking } = await makeHold(driver, host);
    process.env.SPOTEARN_FAIL_STAGE = stage;
    let response;
    try {
      response = await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: booking._id, method: 'wallet' });
    } finally {
      delete process.env.SPOTEARN_FAIL_STAGE;
    }
    assert.equal(response.status, 500, `${stage}: ${JSON.stringify(response.body)}`);
    const storedBooking = await Booking.findById(booking._id);
    assert.equal(storedBooking.status, 'hold');
    assert.equal((await User.findById(driver._id)).walletBalancePaise, 100000);
    assert.equal(await Payment.countDocuments({ bookingId: booking._id }), 0);
    assert.equal(await LedgerEntry.countDocuments({ transactionId: `booking-confirm:${booking._id}` }), 0);
  }
});

test('checkout rollback keeps escrow and does not pay the host; exact paise settle on success', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host', walletBalance: 0 });
  const { booking } = await makeHold(driver, host);
  const confirmed = await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: booking._id, method: 'wallet' });
  assert.equal(confirmed.status, 200);
  const stored = await Booking.findById(booking._id);
  const driverAfterConfirm = await User.findById(driver._id);

  process.env.SPOTEARN_FAIL_STAGE = 'checkout:commit';
  let failed;
  try {
    failed = await request(app).post(`/api/bookings/${booking._id}/checkout`).set(auth(tokenFor(driver))).send({});
  } finally {
    delete process.env.SPOTEARN_FAIL_STAGE;
  }
  assert.equal(failed.status, 500, JSON.stringify(failed.body));
  assert.equal((await Booking.findById(booking._id)).status, 'confirmed');
  assert.equal((await Payment.findOne({ bookingId: booking._id })).status, 'escrow');
  assert.equal((await User.findById(host._id)).walletBalancePaise, 0);
  assert.equal((await User.findById(driver._id)).walletBalancePaise, driverAfterConfirm.walletBalancePaise);
  assert.equal(await LedgerEntry.countDocuments({ transactionId: `booking-release:${booking._id}` }), 0);

  const checkout = await request(app).post(`/api/bookings/${booking._id}/checkout`).set(auth(tokenFor(driver))).send({});
  assert.equal(checkout.status, 200, JSON.stringify(checkout.body));
  assert.equal((await User.findById(host._id)).walletBalancePaise, stored.hostEarningPaise);
  assert.equal((await Payment.findOne({ bookingId: booking._id })).amountPaise, stored.totalAmountPaise);
  const release = await LedgerEntry.find({ transactionId: `booking-release:${booking._id}` });
  assert.equal(release.reduce((sum, entry) => sum + entry.debitPaise, 0), stored.hostEarningPaise);
  assert.equal(release.reduce((sum, entry) => sum + entry.creditPaise, 0), stored.hostEarningPaise);
});

test('extensions are atomic and settle the host exactly once at checkout', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host', walletBalance: 0 });
  const { booking } = await makeHold(driver, host);
  const confirmed = await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: booking._id, method: 'wallet' });
  assert.equal(confirmed.status, 200);
  const beforeExtension = await Booking.findById(booking._id);
  const paymentBefore = await Payment.findOne({ bookingId: booking._id });
  const driverBefore = await User.findById(driver._id);

  process.env.SPOTEARN_FAIL_STAGE = 'extend:commit';
  let failed;
  try {
    failed = await request(app).post(`/api/bookings/${booking._id}/extend`).set(auth(tokenFor(driver))).send({ minutes: 30 });
  } finally {
    delete process.env.SPOTEARN_FAIL_STAGE;
  }
  assert.equal(failed.status, 500, JSON.stringify(failed.body));
  assert.equal((await Booking.findById(booking._id)).endTime.getTime(), beforeExtension.endTime.getTime());
  assert.equal((await Payment.findOne({ bookingId: booking._id })).amountPaise, paymentBefore.amountPaise);
  assert.equal((await User.findById(driver._id)).walletBalancePaise, driverBefore.walletBalancePaise);
  assert.equal(await LedgerEntry.countDocuments({ transactionId: /booking-extension/ }), 0);

  const extended = await request(app).post(`/api/bookings/${booking._id}/extend`).set(auth(tokenFor(driver))).send({ minutes: 30 });
  assert.equal(extended.status, 200, JSON.stringify(extended.body));
  const extendedBooking = await Booking.findById(booking._id);
  assert.equal(extendedBooking.endTime.getTime(), beforeExtension.endTime.getTime() + 30 * 60000);
  assert.equal(extendedBooking.totalAmountPaise, beforeExtension.totalAmountPaise + 2854);
  assert.equal((await User.findById(host._id)).walletBalancePaise, 0);
  assert.equal((await Payment.findOne({ bookingId: booking._id })).amountPaise, extendedBooking.totalAmountPaise);

  const checkout = await request(app).post(`/api/bookings/${booking._id}/checkout`).set(auth(tokenFor(driver))).send({});
  assert.equal(checkout.status, 200, JSON.stringify(checkout.body));
  assert.equal((await User.findById(host._id)).walletBalancePaise, extendedBooking.hostEarningPaise);
  assert.equal((await Payment.findOne({ bookingId: booking._id })).status, 'released');
});

test('payouts debit the wallet and ledger atomically in paise', async () => {
  const host = await makeUser({ role: 'host', walletBalance: 500 });
  const response = await request(app).post('/api/host/payouts').set(auth(tokenFor(host))).send({ amount: 100, upiId: 'host@upi' });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const after = await User.findById(host._id);
  assert.equal(after.walletBalancePaise, 40000);
  const payout = await Payout.findOne({ hostId: host._id });
  assert.equal(payout.amountPaise, 10000);
  const entries = await LedgerEntry.find({ transactionId: `payout:${payout._id}` });
  assert.equal(entries.reduce((sum, entry) => sum + entry.debitPaise, 0), 10000);
  assert.equal(entries.reduce((sum, entry) => sum + entry.creditPaise, 0), 10000);

  const topup = await request(app).post('/api/host/wallet/topup').set(auth(tokenFor(host))).send({ amount: 50, method: 'upi' });
  assert.equal(topup.status, 200, JSON.stringify(topup.body));
  assert.equal((await User.findById(host._id)).walletBalancePaise, 45000);
  const topupEntries = await LedgerEntry.find({ transactionId: `wallet-topup:${topup.body.payment._id}` });
  assert.equal(topupEntries.reduce((sum, entry) => sum + entry.debitPaise, 0), 5000);
  assert.equal(topupEntries.reduce((sum, entry) => sum + entry.creditPaise, 0), 5000);
});

test('no-show refund and overstay charging are idempotent', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host', walletBalance: 0 });
  const { booking } = await makeHold(driver, host);
  await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: booking._id, method: 'wallet' });
  const beforeNoShow = (await User.findById(driver._id)).walletBalancePaise;
  const stored = await Booking.findById(booking._id);
  const noShowBooking = await processNoShow(booking._id);
  assert.ok(noShowBooking);
  assert.equal(noShowBooking.status, 'noShow');
  assert.equal(await processNoShow(booking._id), null);
  const afterNoShow = (await User.findById(driver._id)).walletBalancePaise;
  assert.equal(afterNoShow - beforeNoShow, Math.round(stored.totalAmountPaise * 0.5));
  assert.equal(await Payment.countDocuments({ bookingId: booking._id, status: 'refunded' }), 2);

  const overstayDriver = await makeUser({ walletBalance: 1000 });
  const overstayHost = await makeUser({ role: 'host', walletBalance: 0 });
  const overstaySpot = await makeSpot(overstayHost);
  const end = new Date(Date.now() - 45 * 60000);
  const overstay = await Booking.create({
    spotId: overstaySpot._id,
    driverId: overstayDriver._id,
    hostId: overstayHost._id,
    startTime: new Date(end.getTime() - 4 * 3600000),
    endTime: end,
    type: 'hourly',
    status: 'checkedIn',
    ...moneyBreakdownPaise(5000),
  });
  const first = await chargeOverstay(overstay._id);
  assert.equal(first.chargedPaise, 10000);
  assert.equal(await chargeOverstay(overstay._id), null);
  assert.equal((await User.findById(overstayDriver._id)).walletBalancePaise, 90000);
  const overstayEntries = await LedgerEntry.find({ transactionId: /^overstay:/ });
  assert.equal(overstayEntries.reduce((sum, entry) => sum + entry.debitPaise, 0), 10000);
  assert.equal(overstayEntries.reduce((sum, entry) => sum + entry.creditPaise, 0), 10000);
});

test('dispute refund rollback leaves the wallet and dispute untouched', async () => {
  const admin = await makeUser({ role: 'admin' });
  const host = await makeUser({ role: 'host' });
  const driver = await makeUser({ walletBalance: 100 });
  const spot = await makeSpot(host);
  const booking = await Booking.create({
    spotId: spot._id,
    driverId: driver._id,
    hostId: host._id,
    ...futureRange(2),
    type: 'hourly',
    status: 'checkedOut',
    ...moneyBreakdownPaise(10000),
  });
  const dispute = await Dispute.create({ bookingId: booking._id, raisedBy: driver._id, reason: 'gateDenied' });
  process.env.SPOTEARN_FAIL_STAGE = 'dispute:commit';
  let response;
  try {
    response = await request(app).patch(`/api/admin/disputes/${dispute._id}`).set(auth(tokenFor(admin))).send({ status: 'resolved', refundAmount: 25 });
  } finally {
    delete process.env.SPOTEARN_FAIL_STAGE;
  }
  assert.equal(response.status, 500, JSON.stringify(response.body));
  assert.equal((await User.findById(driver._id)).walletBalancePaise, 10000);
  assert.equal((await Dispute.findById(dispute._id)).status, 'open');
  assert.equal(await Payment.countDocuments({ 'meta.reason': 'dispute refund' }), 0);
});

test('API money fields remain rupee-compatible while paise are canonical', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  assert.equal(driver.walletBalance, 1000);
  assert.equal(driver.walletBalancePaise, paise(1000));
  const host = await makeUser({ role: 'host' });
  const { booking } = await makeHold(driver, host);
  const stored = await Booking.findById(booking._id);
  assert.equal(stored.totalAmount, stored.totalAmountPaise / 100);
  assert.equal(stored.baseAmount + stored.commission + stored.gst, stored.totalAmount);
  const response = await request(app).get('/api/bookings/my').set(auth(tokenFor(driver)));
  assert.equal(response.status, 200);
  assert.equal(response.body.bookings[0].totalAmount, stored.totalAmount);
  assert.equal(response.body.bookings[0].totalAmountPaise, stored.totalAmountPaise);
});
