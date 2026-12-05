const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, makeSpot, tokenFor, futureRange } = require('./helpers');
const { app } = require('../src/index');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });
const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

test('participants can download a receipt and outsiders cannot', async () => {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host' });
  const outsider = await makeUser();
  const spot = await makeSpot(host, { title: 'Receipt test spot' });
  const hold = await request(app).post('/api/bookings/hold').set(auth(driver)).send({ spotId: String(spot._id), ...futureRange(2), type: 'hourly' });
  assert.equal(hold.status, 200);
  const bookingId = hold.body.booking._id;
  assert.equal((await request(app).post('/api/bookings/confirm').set(auth(driver)).send({ bookingId, method: 'wallet' })).status, 200);

  const receipt = await request(app).get(`/api/bookings/${bookingId}/receipt`).set(auth(driver));
  assert.equal(receipt.status, 200);
  assert.match(receipt.headers['content-type'], /text\/html/);
  assert.match(receipt.text, /SpotEarn/);
  assert.match(receipt.text, /Receipt test spot/);
  assert.match(receipt.text, /Total/);
  assert.equal((await request(app).get(`/api/bookings/${bookingId}/receipt`).set(auth(outsider))).status, 403);
  assert.equal((await request(app).get(`/api/bookings/${bookingId}/receipt`)).status, 401);
});
