const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, makeSpot, tokenFor } = require('./helpers');
const { app } = require('../src/index');
const { Notification } = require('../src/models');
const { notifyMatchingSavedSearches } = require('../src/services/saved-search.service');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });
const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

test('saved searches are stored, listed, deleted, and notified once per matching spot', async () => {
  const driver = await makeUser();
  const host = await makeUser({ role: 'host' });
  const created = await request(app).post('/api/saved-searches').set(auth(driver)).send({ label: 'Office', city: 'Bengaluru', q: 'Koramangala', maxPrice: 100, vehicleType: 'sedan' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await request(app).get('/api/saved-searches').set(auth(driver))).body.searches.length, 1);

  const spot = await makeSpot(host, { city: 'Bengaluru', locality: 'Koramangala', title: 'Saved search match', pricePerHour: 50 });
  const other = await makeSpot(host, { city: 'Mumbai', locality: 'Bandra', title: 'Other city' });
  assert.equal(await notifyMatchingSavedSearches(spot), 1);
  assert.equal(await notifyMatchingSavedSearches(spot), 0);
  assert.equal(await notifyMatchingSavedSearches(other), 0);
  assert.equal(await Notification.countDocuments({ userId: driver._id, type: 'saved_search' }), 1);

  assert.equal((await request(app).delete(`/api/saved-searches/${created.body.search._id}`).set(auth(driver))).status, 200);
  assert.equal((await request(app).get('/api/saved-searches').set(auth(driver))).body.searches.length, 0);
  assert.equal((await request(app).get('/api/saved-searches')).status, 401);
});
