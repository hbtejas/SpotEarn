const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, reset, close, makeUser, makeSpot, futureRange } = require('./helpers');
const { Spot, City, Locality, Building, User, Booking, Payment, Payout, LedgerEntry } = require('../src/models');
const { migrate } = require('../src/migrations/normalize');
const { migrateMoney } = require('../src/migrations/money-paise');
const { moneyBreakdown } = require('../src/utils');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

test('normalization migration is idempotent and links spots to city, locality, and building', async () => {
  const host = await makeUser({ role: 'host' });
  await makeSpot(host);
  await makeSpot(host, { title: 'Second slot in same building' });

  const first = await migrate();
  assert.equal(first.spots, 2);
  assert.equal(first.updated, 2);
  assert.equal(await City.countDocuments(), 1);
  assert.equal(await Locality.countDocuments(), 1);
  assert.equal(await Building.countDocuments(), 1);

  const spots = await Spot.find({});
  for (const spot of spots) {
    assert.ok(spot.cityId);
    assert.ok(spot.localityId);
    assert.ok(spot.buildingId);
    assert.equal(spot.timezone, 'Asia/Kolkata');
  }

  await migrate();
  assert.equal(await City.countDocuments(), 1);
  assert.equal(await Building.countDocuments(), 1);
  assert.equal(await Spot.countDocuments({ cityId: { $exists: true } }), 2);
});

test('money migration backfills paise idempotently and preserves exact legacy values', async () => {
  const host = await makeUser({ role: 'host' });
  const driver = await makeUser({ walletBalance: 123.45 });
  const spot = await makeSpot(host);
  const booking = await Booking.create({
    spotId: spot._id,
    driverId: driver._id,
    hostId: host._id,
    ...futureRange(2),
    type: 'hourly',
    status: 'hold',
    ...moneyBreakdown(150),
  });
  const payment = await Payment.create({ bookingId: booking._id, userId: driver._id, method: 'wallet', amount: 171.24, status: 'created' });
  const payout = await Payout.create({ hostId: host._id, amount: 500, upiId: 'host@upi' });
  const debit = await LedgerEntry.create({ transactionId: 'migration-ledger', sequence: 0, account: 'escrow', debit: 10, credit: 0 });
  const credit = await LedgerEntry.create({ transactionId: 'migration-ledger', sequence: 1, account: 'host_payable', debit: 0, credit: 10 });

  await User.collection.updateOne({ _id: driver._id }, { $unset: { walletBalancePaise: '' }, $set: { walletBalance: 123.45 } });
  await Booking.collection.updateOne({ _id: booking._id }, { $unset: { baseAmountPaise: '', commissionPaise: '', gstPaise: '', totalAmountPaise: '', hostEarningPaise: '' } });
  await Payment.collection.updateOne({ _id: payment._id }, { $unset: { amountPaise: '', expectedAmountPaise: '' } });
  await Payout.collection.updateOne({ _id: payout._id }, { $unset: { amountPaise: '' } });
  await LedgerEntry.collection.updateOne({ _id: debit._id }, { $unset: { debitPaise: '' } });
  await LedgerEntry.collection.updateOne({ _id: credit._id }, { $unset: { creditPaise: '' } });

  const logger = { log() {}, error() {} };
  const report = await migrateMoney({ apply: true, logger });
  assert.equal(report.applied, true);
  assert.deepEqual(report.mismatches, []);

  const migratedUser = await User.findById(driver._id);
  const migratedBooking = await Booking.findById(booking._id);
  const migratedPayment = await Payment.findById(payment._id);
  assert.equal(migratedUser.walletBalancePaise, 12345);
  assert.equal(migratedBooking.totalAmountPaise, 17124);
  assert.equal(migratedPayment.amountPaise, 17124);
  assert.equal((await Payout.findById(payout._id)).amountPaise, 50000);
  assert.equal((await LedgerEntry.findById(debit._id)).debitPaise, 1000);
  assert.equal((await LedgerEntry.findById(credit._id)).creditPaise, 1000);

  const second = await migrateMoney({ apply: false, logger });
  assert.ok(Object.values(second.models).every((stats) => stats.patched === 0));
  assert.equal(second.verification.bookingMismatchCount, 0);
  assert.equal(second.verification.ledgerMismatchCount, 0);
});

test('money migration rejects conflicting paise and rupee values without writing', async () => {
  const user = await makeUser({ walletBalance: 500 });
  await User.collection.updateOne({ _id: user._id }, { $set: { walletBalance: 1, walletBalancePaise: 999 } });
  const report = await migrateMoney({ apply: true, logger: { log() {}, error() {} } });
  assert.ok(report.mismatches.some((message) => message.includes('walletBalance')));
  assert.equal((await User.findById(user._id)).walletBalancePaise, 999);
});

test('money migration detects duplicate escrow payments', async () => {
  const host = await makeUser({ role: 'host' });
  const driver = await makeUser();
  const spot = await makeSpot(host);
  const booking = await Booking.create({
    spotId: spot._id,
    driverId: driver._id,
    hostId: host._id,
    ...futureRange(2),
    type: 'hourly',
    status: 'hold',
    ...moneyBreakdown(150),
  });
  const indexes = await Payment.collection.indexes();
  const hasUniqueEscrow = indexes.some((index) => index.name === 'unique_escrow_per_booking');
  if (hasUniqueEscrow) await Payment.collection.dropIndex('unique_escrow_per_booking');
  try {
    await Payment.collection.insertMany([
      { bookingId: booking._id, userId: driver._id, method: 'wallet', amount: 171.24, amountPaise: 17124, status: 'escrow', createdAt: new Date(), updatedAt: new Date() },
      { bookingId: booking._id, userId: driver._id, method: 'wallet', amount: 171.24, amountPaise: 17124, status: 'escrow', createdAt: new Date(), updatedAt: new Date() },
    ]);
    const report = await migrateMoney({ apply: false, logger: { log() {}, error() {} } });
    assert.equal(report.duplicateEscrows.length, 1);
    assert.equal(report.duplicateEscrows[0].count, 2);
  } finally {
    await Payment.deleteMany({ bookingId: booking._id });
    if (hasUniqueEscrow) {
      await Payment.collection.createIndex(
        { bookingId: 1 },
        { unique: true, partialFilterExpression: { status: 'escrow' }, name: 'unique_escrow_per_booking' }
      );
    }
  }
});
