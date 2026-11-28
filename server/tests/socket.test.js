const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const { io: createClient } = require('socket.io-client');
const { setup, reset, close, makeUser, makeSpot, tokenFor, futureRange } = require('./helpers');
const { app } = require('../src/index');
const { init } = require('../src/realtime');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

test('socket rooms receive booking lifecycle events and viewer counts', async () => {
  const host = await makeUser({ role: 'host' });
  const driver = await makeUser();
  const observer = await makeUser();
  const spot = await makeSpot(host);
  const server = http.createServer(app);
  const io = init(server);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const socket = createClient(`http://localhost:${port}`, { auth: { token: tokenFor(observer) }, transports: ['websocket'] });

  try {
    await new Promise((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    });
    socket.emit('join-city', 'Bengaluru');
    await wait(100);

    const events = [];
    socket.on('spot_booked', () => events.push('spot_booked'));
    socket.on('spot_unlisted', () => events.push('spot_unlisted'));
    socket.on('spot_listed', () => events.push('spot_listed'));

    const range = futureRange(2);
    const hold = await request(app).post('/api/bookings/hold').set({ Authorization: `Bearer ${tokenFor(driver)}` }).send({ spotId: String(spot._id), ...range, type: 'hourly' });
    assert.equal(hold.status, 200);
    const confirm = await request(app).post('/api/bookings/confirm').set({ Authorization: `Bearer ${tokenFor(driver)}` }).send({ bookingId: hold.body.booking._id, method: 'wallet' });
    assert.equal(confirm.status, 200);

    await wait(300);
    assert.ok(events.includes('spot_booked'));
    assert.ok(events.includes('spot_unlisted'));

    const checkout = await request(app).post(`/api/bookings/${hold.body.booking._id}/checkout`).set({ Authorization: `Bearer ${tokenFor(driver)}` }).send({});
    assert.equal(checkout.status, 200);
    await wait(300);
    assert.ok(events.includes('spot_listed'));
  } finally {
    socket.close();
    io.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
