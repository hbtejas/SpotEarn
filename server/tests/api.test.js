const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, reset, close, makeUser, makeSpot, tokenFor, futureRange, phone } = require('./helpers');
const { app } = require('../src/index');
const { User, Spot, Booking, Payment, Dispute, Review, LedgerEntry, City, Building, AuditEvent } = require('../src/models');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

function auth(token) { return { Authorization: `Bearer ${token}` }; }

test('OTP authentication and blocked-account enforcement', async () => {
  const otpRes = await request(app).post('/api/auth/send-otp').send({ phone: '9876500001' });
  assert.equal(otpRes.status, 200);
  assert.equal(otpRes.body.demoOtp, '123456');

  const bad = await request(app).post('/api/auth/verify-otp').send({ phone: '9876500001', otp: '000000' });
  assert.equal(bad.status, 400);

  const verified = await request(app).post('/api/auth/verify-otp').send({ phone: '9876500001', otp: '123456', name: 'OTP Driver', vehicleType: 'sedan' });
  assert.equal(verified.status, 200);
  assert.ok(verified.body.token);
  assert.equal(verified.body.user.name, 'OTP Driver');

  const me = await request(app).get('/api/auth/me').set(auth(verified.body.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.phone, '9876500001');

  const blocked = await makeUser({ blocked: true });
  const blockedRes = await request(app).get('/api/spots/my').set(auth(tokenFor(blocked)));
  assert.equal(blockedRes.status, 403);
  assert.equal(blockedRes.body.error.code, 'ACCOUNT_BLOCKED');
});

test('refresh tokens rotate and detect reuse', async () => {
  await request(app).post('/api/auth/send-otp').send({ phone: '9876500011' });
  const verified = await request(app).post('/api/auth/verify-otp').send({ phone: '9876500011', otp: '123456', name: 'Refresh User' });
  assert.equal(verified.status, 200);
  assert.ok(verified.body.refreshToken);
  const firstRefresh = await request(app).post('/api/auth/refresh').send({ refreshToken: verified.body.refreshToken });
  assert.equal(firstRefresh.status, 200);
  assert.ok(firstRefresh.body.token);
  assert.notEqual(firstRefresh.body.refreshToken, verified.body.refreshToken);

  const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken: verified.body.refreshToken });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.body.error.code, 'REFRESH_REUSED');

  const familyRevoked = await request(app).post('/api/auth/refresh').send({ refreshToken: firstRefresh.body.refreshToken });
  assert.equal(familyRevoked.status, 401);
});

test('profile validation rejects invalid vehicle types', async () => {  const user = await makeUser();
  const res = await request(app).patch('/api/auth/me').set(auth(tokenFor(user))).send({ vehicleType: 'rocket' });
  assert.equal(res.status, 400);
  const ok = await request(app).patch('/api/auth/me').set(auth(tokenFor(user))).send({ vehicleType: 'suv' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.vehicleType, 'suv');
});

test('approved spots are discoverable; pending spots stay hidden; toggling removes them', async () => {
  const host = await makeUser({ role: 'host' });
  const otherHost = await makeUser({ role: 'host' });
  const approved = await makeSpot(host);
  await makeSpot(host, { title: 'Pending spot', status: 'pending' });

  const nearby = await request(app).get('/api/spots/nearby?lat=12.9352&lng=77.6245&radius=5');
  assert.equal(nearby.status, 200);
  assert.equal(nearby.body.spots.length, 1);
  assert.equal(nearby.body.spots[0].title, approved.title);

  const pendingDetail = await request(app).get(`/api/spots/${(await Spot.findOne({ status: 'pending' }))._id}`);
  assert.equal(pendingDetail.status, 404);

  const forbidden = await request(app).patch(`/api/spots/${approved._id}/toggle`).set(auth(tokenFor(otherHost))).send({ isListed: false });
  assert.equal(forbidden.status, 403);

  const toggled = await request(app).patch(`/api/spots/${approved._id}/toggle`).set(auth(tokenFor(host))).send({ isListed: false });
  assert.equal(toggled.status, 200);
  const afterToggle = await request(app).get('/api/spots/nearby?lat=12.9352&lng=77.6245&radius=5');
  assert.equal(afterToggle.body.spots.length, 0);

  const mine = await request(app).get('/api/spots/my').set(auth(tokenFor(host)));
  assert.equal(mine.status, 200);
  assert.equal(mine.body.length, 2);
});

test('booking engine: conflict, payment failure, confirm, check-in, checkout, refund', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const otherDriver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host', walletBalance: 0 });
  const spot = await makeSpot(host);
  const range = futureRange(2);
  const payload = { spotId: String(spot._id), ...range, type: 'hourly' };

  const hold = await request(app).post('/api/bookings/hold').set(auth(tokenFor(driver))).send(payload);
  assert.equal(hold.status, 200);
  assert.ok(hold.body.booking._id);

  const conflict = await request(app).post('/api/bookings/hold').set(auth(tokenFor(otherDriver))).send(payload);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, 'JUST_BOOKED');

  const failed = await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: hold.body.booking._id, method: 'wallet', simulate: 'failure' });
  assert.equal(failed.status, 402);
  assert.equal((await Booking.findById(hold.body.booking._id)).status, 'hold');

  const confirmed = await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: hold.body.booking._id, method: 'wallet' });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.booking.status, 'confirmed');
  assert.equal(confirmed.body.booking.gateOtp.length, 4);
  assert.ok(confirmed.body.booking.qrToken);

  const otherView = await request(app).get(`/api/bookings/${hold.body.booking._id}`).set(auth(tokenFor(otherDriver)));
  assert.equal(otherView.status, 403);

  const badOtp = await request(app).post(`/api/bookings/${hold.body.booking._id}/checkin`).set(auth(tokenFor(driver))).send({ otp: '0000' });
  assert.equal(badOtp.status, 400);
  const checkedIn = await request(app).post(`/api/bookings/${hold.body.booking._id}/checkin`).set(auth(tokenFor(driver))).send({ otp: confirmed.body.booking.gateOtp });
  assert.equal(checkedIn.status, 200);

  const checkout = await request(app).post(`/api/bookings/${hold.body.booking._id}/checkout`).set(auth(tokenFor(driver))).send({});
  assert.equal(checkout.status, 200);
  const hostAfter = await User.findById(host._id);
  assert.equal(hostAfter.walletBalance, confirmed.body.booking.hostEarning);
  const secondCheckout = await request(app).post(`/api/bookings/${hold.body.booking._id}/checkout`).set(auth(tokenFor(driver))).send({});
  assert.equal(secondCheckout.status, 400);

  const range2 = futureRange(2, 2);
  const hold2 = await request(app).post('/api/bookings/hold').set(auth(tokenFor(driver))).send({ spotId: String(spot._id), ...range2, type: 'hourly' });
  const confirm2 = await request(app).post('/api/bookings/confirm').set(auth(tokenFor(driver))).send({ bookingId: hold2.body.booking._id, method: 'wallet' });
  assert.equal(confirm2.status, 200);
  const walletBefore = (await User.findById(driver._id)).walletBalance;
  const cancel = await request(app).post(`/api/bookings/${hold2.body.booking._id}/cancel`).set(auth(tokenFor(driver))).send({});
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.booking.refundAmount, confirm2.body.booking.totalAmount);
  const walletAfter = (await User.findById(driver._id)).walletBalance;
  assert.ok(Math.abs(walletAfter - (walletBefore + confirm2.body.booking.totalAmount)) < 0.01);

  const ledger = await LedgerEntry.find({ bookingId: hold.body.booking._id });
  const debits = ledger.reduce((sum, entry) => sum + entry.debit, 0);
  const credits = ledger.reduce((sum, entry) => sum + entry.credit, 0);
  assert.equal(Math.round(debits * 100), Math.round(credits * 100));
  assert.ok(ledger.some((entry) => entry.account === 'host_wallet' && entry.credit > 0));
  const refundLedger = await LedgerEntry.find({ transactionId: `booking-refund:${hold2.body.booking._id}:cancellation` });
  assert.equal(Math.round(refundLedger.reduce((sum, entry) => sum + entry.debit, 0) * 100), Math.round(refundLedger.reduce((sum, entry) => sum + entry.credit, 0) * 100));
});

test('idempotency keys prevent duplicate holds', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host' });
  const spot = await makeSpot(host);
  const range = futureRange(2);
  const body = { spotId: String(spot._id), ...range, type: 'hourly' };
  const key = 'test-hold-idempotency-key';
  const first = await request(app).post('/api/bookings/hold').set(auth(tokenFor(driver))).set('Idempotency-Key', key).send(body);
  const second = await request(app).post('/api/bookings/hold').set(auth(tokenFor(driver))).set('Idempotency-Key', key).send(body);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(String(first.body.booking._id), String(second.body.booking._id));
  assert.equal(await Booking.countDocuments({ spotId: spot._id }), 1);
});

test('spot creation normalizes city/building references and uploads require configuration', async () => {
  const host = await makeUser({ role: 'host' });
  const created = await request(app).post('/api/spots').set(auth(tokenFor(host))).send({
    title: 'Normalized API spot', address: 'Indiranagar, Bengaluru', city: 'Bengaluru', locality: 'Indiranagar',
    lat: 12.9784, lng: 77.6408, vehicleTypes: ['sedan'], pricePerHour: 50, pricePerDay: 250,
    amenities: { covered: true }, gateInstructions: 'Gate 1',
  });
  assert.equal(created.status, 200);
  assert.ok(created.body.cityId);
  assert.ok(created.body.buildingId);
  assert.equal(await City.countDocuments(), 1);
  assert.equal(await Building.countDocuments(), 1);
  const cities = await request(app).get('/api/cities');
  assert.equal(cities.status, 200);
  assert.equal(cities.body.cities.length, 1);
  const signed = await request(app).post('/api/uploads/sign').set(auth(tokenFor(host))).send({ folder: 'spots' });
  assert.equal(signed.status, 503);
});

test('admin approvals create audit records', async () => {
  const admin = await makeUser({ role: 'admin' });
  const host = await makeUser({ role: 'host' });
  const spot = await makeSpot(host, { status: 'pending' });
  const approved = await request(app).patch(`/api/admin/spots/${spot._id}/approve`).set(auth(tokenFor(admin))).send({ status: 'approved' });
  assert.equal(approved.status, 200);
  assert.equal(await AuditEvent.countDocuments({ action: 'spot.approve' }), 1);
});

test('admin-only operations, approvals, blocking, and dispute refunds', async () => {
  const admin = await makeUser({ role: 'admin' });
  const host = await makeUser({ role: 'host' });
  const driver = await makeUser({ walletBalance: 100 });
  const spot = await makeSpot(host, { status: 'pending' });

  const nonAdmin = await request(app).get('/api/admin/stats').set(auth(tokenFor(host)));
  assert.equal(nonAdmin.status, 403);

  const stats = await request(app).get('/api/admin/stats').set(auth(tokenFor(admin)));
  assert.equal(stats.status, 200);
  assert.ok('totalUsers' in stats.body);

  const approve = await request(app).patch(`/api/admin/spots/${spot._id}/approve`).set(auth(tokenFor(admin))).send({ status: 'approved' });
  assert.equal(approve.status, 200);

  const block = await request(app).patch(`/api/admin/users/${driver._id}/block`).set(auth(tokenFor(admin))).send({ blocked: true });
  assert.equal(block.status, 200, JSON.stringify(block.body));
  const blockedRequest = await request(app).get('/api/spots/my').set(auth(tokenFor(driver)));
  assert.equal(blockedRequest.status, 403);

  const booking = await Booking.create({ spotId: spot._id, driverId: driver._id, hostId: host._id, ...futureRange(2), type: 'hourly', status: 'checkedOut', baseAmount: 100, commission: 12, gst: 2.16, totalAmount: 114.16, hostEarning: 100 });
  const dispute = await Dispute.create({ bookingId: booking._id, raisedBy: driver._id, reason: 'gateDenied', description: 'test' });
  const resolved = await request(app).patch(`/api/admin/disputes/${dispute._id}`).set(auth(tokenFor(admin))).send({ status: 'resolved', refundAmount: 25, adminNote: 'goodwill' });
  assert.equal(resolved.status, 200, JSON.stringify(resolved.body));
  const driverAfter = await User.findById(driver._id);
  assert.equal(driverAfter.walletBalance, 125);
});

test('booking chat and reviews are participant-only', async () => {
  const driver = await makeUser();
  const other = await makeUser();
  const host = await makeUser({ role: 'host' });
  const spot = await makeSpot(host);
  const booking = await Booking.create({ spotId: spot._id, driverId: driver._id, hostId: host._id, ...futureRange(2), type: 'hourly', status: 'checkedOut', baseAmount: 100, commission: 12, gst: 2.16, totalAmount: 114.16, hostEarning: 100 });

  const forbiddenMessage = await request(app).get(`/api/bookings/${booking._id}/messages`).set(auth(tokenFor(other)));
  assert.equal(forbiddenMessage.status, 403);
  const sent = await request(app).post(`/api/bookings/${booking._id}/messages`).set(auth(tokenFor(driver))).send({ text: 'Hello host' });
  assert.equal(sent.status, 200);
  const messages = await request(app).get(`/api/bookings/${booking._id}/messages`).set(auth(tokenFor(host)));
  assert.equal(messages.status, 200);
  assert.equal(messages.body.messages.length, 1);

  const badReview = await request(app).post(`/api/bookings/${booking._id}/review`).set(auth(tokenFor(other))).send({ rating: 5 });
  assert.equal(badReview.status, 403);
  const review = await request(app).post(`/api/bookings/${booking._id}/review`).set(auth(tokenFor(driver))).send({ rating: 5, comment: 'Great' });
  assert.equal(review.status, 200);
  assert.equal((await Review.countDocuments({ bookingId: booking._id })), 1);
});
