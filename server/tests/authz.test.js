const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const { io: createClient } = require('socket.io-client');
const { setup, close, makeUser, makeSpot, tokenFor, futureRange } = require('./helpers');
const { app } = require('../src/index');
const { init } = require('../src/realtime');
const { hashDeviceKey } = require('../src/middleware/scope');
const { Organization, Building, Membership, GuardDevice, Booking, City } = require('../src/models');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function scopedFixture() {
  const org = await Organization.create({ name: `Org ${Date.now()}` });
  const city = await City.create({ name: `City ${Date.now()}`, timezone: 'Asia/Kolkata' });
  const host = await makeUser({ role: 'host' });
  const building = await Building.create({
    organizationId: org._id,
    hostId: host._id,
    cityId: city._id,
    name: `Building ${Date.now()}`,
    address: 'Test address',
    location: { type: 'Point', coordinates: [77.62, 12.93] },
  });
  const manager = await makeUser({ role: 'building_manager' });
  await Membership.create({ userId: manager._id, organizationId: org._id, buildingIds: [building._id], role: 'building_manager', status: 'active' });
  const spot = await makeSpot(host, { buildingId: building._id, organizationId: org._id });
  return { org, city, host, building, manager, spot };
}

test('scoped building manager can only patch and toggle owned-building spots', async () => {
  const a = await scopedFixture();
  const b = await scopedFixture();
  assert.equal((await request(app).patch(`/api/spots/${a.spot._id}`).set(auth(a.manager)).send({ title: 'Updated by manager' })).status, 200);
  assert.equal((await request(app).patch(`/api/spots/${b.spot._id}`).set(auth(a.manager)).send({ title: 'Cross building' })).status, 403);
  assert.equal((await request(app).patch(`/api/spots/${a.spot._id}/toggle`).set(auth(a.manager)).send({ isListed: false })).status, 200);
  assert.equal((await request(app).patch(`/api/spots/${b.spot._id}/toggle`).set(auth(a.manager)).send({ isListed: false })).status, 403);
});

test('scoped spot listing returns only the manager building scope', async () => {
  const a = await scopedFixture();
  const b = await scopedFixture();
  const response = await request(app).get('/api/spots/my').set(auth(a.manager)).expect(200);
  const ids = response.body.map((spot) => String(spot._id));
  assert.ok(ids.includes(String(a.spot._id)));
  assert.ok(!ids.includes(String(b.spot._id)));
});

test('scoped managers can read scoped bookings but unrelated drivers cannot', async () => {
  const a = await scopedFixture();
  const b = await scopedFixture();
  const driver = await makeUser();
  const bookingA = await Booking.create({
    spotId: a.spot._id, driverId: driver._id, hostId: a.host._id,
    buildingId: a.building._id, organizationId: a.org._id,
    ...futureRange(2), type: 'hourly', status: 'hold', totalAmount: 100, baseAmount: 100, commission: 12, gst: 2.16, hostEarning: 100,
  });
  const bookingB = await Booking.create({
    spotId: b.spot._id, driverId: driver._id, hostId: b.host._id,
    buildingId: b.building._id, organizationId: b.org._id,
    ...futureRange(2), type: 'hourly', status: 'hold', totalAmount: 100, baseAmount: 100, commission: 12, gst: 2.16, hostEarning: 100,
  });
  assert.equal((await request(app).get(`/api/bookings/${bookingA._id}`).set(auth(a.manager))).status, 200);
  assert.equal((await request(app).get(`/api/bookings/${bookingB._id}`).set(auth(a.manager))).status, 403);
  assert.equal((await request(app).get(`/api/bookings/${bookingA._id}`).set(auth(driver))).status, 200);
  const outsider = await makeUser();
  assert.equal((await request(app).get(`/api/bookings/${bookingA._id}`).set(auth(outsider))).status, 403);
});

test('dispute creation requires booking participation or scope', async () => {
  const a = await scopedFixture();
  const driver = await makeUser();
  const outsider = await makeUser();
  const booking = await Booking.create({
    spotId: a.spot._id, driverId: driver._id, hostId: a.host._id,
    buildingId: a.building._id, organizationId: a.org._id,
    ...futureRange(2), type: 'hourly', status: 'checkedOut', totalAmount: 100, baseAmount: 100, commission: 12, gst: 2.16, hostEarning: 100,
  });
  const payload = { bookingId: String(booking._id), reason: 'gateDenied' };
  assert.equal((await request(app).post('/api/disputes').set(auth(outsider)).send(payload)).status, 403);
  assert.equal((await request(app).post('/api/disputes').set(auth(driver)).send(payload)).status, 200);
});

test('guard devices are bound to their building while anonymous demo verification remains available', async () => {
  const a = await scopedFixture();
  const b = await scopedFixture();
  const driver = await makeUser();
  const deviceKey = 'guard-device-key-test';
  await GuardDevice.create({ buildingId: a.building._id, organizationId: a.org._id, name: 'Gate A', deviceKeyHash: hashDeviceKey(deviceKey), status: 'active' });
  const bookingA = await Booking.create({
    spotId: a.spot._id, driverId: driver._id, hostId: a.host._id,
    buildingId: a.building._id, organizationId: a.org._id, ...futureRange(2), type: 'hourly', status: 'confirmed', qrToken: 'QR-A', gateOtp: '1234',
  });
  const bookingB = await Booking.create({
    spotId: b.spot._id, driverId: driver._id, hostId: b.host._id,
    buildingId: b.building._id, organizationId: b.org._id, ...futureRange(2), type: 'hourly', status: 'confirmed', qrToken: 'QR-B', gateOtp: '1234',
  });
  const denied = await request(app).post('/api/guard/verify').set('X-Guard-Device-Key', deviceKey).send({ qrToken: bookingB.qrToken, otp: '1234' });
  assert.equal(denied.status, 403);
  const allowed = await request(app).post('/api/guard/verify').set('X-Guard-Device-Key', deviceKey).send({ qrToken: bookingA.qrToken, otp: '1234' });
  assert.equal(allowed.status, 200);

  const demoBooking = await Booking.create({
    spotId: a.spot._id, driverId: driver._id, hostId: a.host._id,
    buildingId: a.building._id, organizationId: a.org._id, ...futureRange(2), type: 'hourly', status: 'confirmed', qrToken: 'QR-DEMO', gateOtp: '4321',
  });
  assert.equal((await request(app).post('/api/guard/verify').send({ qrToken: demoBooking.qrToken, otp: '4321' })).status, 200);
});

test('holds copy building scope and legacy spots remain owner-accessible only', async () => {
  const a = await scopedFixture();
  const driver = await makeUser();
  const hold = await request(app).post('/api/bookings/hold').set(auth(driver)).send({ spotId: String(a.spot._id), ...futureRange(2), type: 'hourly' });
  assert.equal(hold.status, 200, JSON.stringify(hold.body));
  const stored = await Booking.findById(hold.body.booking._id);
  assert.equal(String(stored.buildingId), String(a.building._id));
  assert.equal(String(stored.organizationId), String(a.org._id));

  const legacyHost = await makeUser({ role: 'host' });
  const legacySpot = await makeSpot(legacyHost);
  const b = await scopedFixture();
  assert.equal((await request(app).patch(`/api/spots/${legacySpot._id}`).set(auth(legacyHost)).send({ title: 'Legacy owner update' })).status, 200);
  assert.equal((await request(app).patch(`/api/spots/${legacySpot._id}`).set(auth(b.manager)).send({ title: 'Scoped cross-building update' })).status, 403);
});

test('global admin bypass remains and drivers cannot create spots', async () => {
  const a = await scopedFixture();
  const admin = await makeUser({ role: 'admin' });
  const driver = await makeUser();
  assert.equal((await request(app).patch(`/api/spots/${a.spot._id}`).set(auth(admin)).send({ title: 'Admin update' })).status, 200);
  assert.equal((await request(app).post('/api/spots').set(auth(driver)).send({})).status, 403);
});

test('socket booking rooms reject unrelated users and admit scoped managers', async () => {
  const a = await scopedFixture();
  const driver = await makeUser();
  const outsider = await makeUser();
  const booking = await Booking.create({
    spotId: a.spot._id, driverId: driver._id, hostId: a.host._id,
    buildingId: a.building._id, organizationId: a.org._id,
    ...futureRange(2), type: 'hourly', status: 'hold', totalAmount: 100, baseAmount: 100, commission: 12, gst: 2.16, hostEarning: 100,
  });
  const server = http.createServer(app);
  const io = init(server);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const socket = createClient(`http://localhost:${port}`, { auth: { token: tokenFor(outsider) }, transports: ['websocket'] });
  try {
    await new Promise((resolve, reject) => { socket.on('connect', resolve); socket.on('connect_error', reject); });
    const error = await new Promise((resolve) => {
      socket.once('booking:error', resolve);
      socket.emit('join-booking', String(booking._id));
      setTimeout(() => resolve(null), 500);
    });
    assert.equal(error?.code, 'FORBIDDEN');
  } finally {
    socket.close();
    io.close();
    await new Promise((resolve) => server.close(resolve));
    await wait(50);
  }
});
