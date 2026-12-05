const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, makeSpot, tokenFor } = require('./helpers');
const { app } = require('../src/index');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });
const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

test('favorites are authenticated, idempotent, and limited to approved spots', async () => {
  const driver = await makeUser();
  const host = await makeUser({ role: 'host' });
  const spot = await makeSpot(host, { title: 'Favorite spot' });
  const pending = await makeSpot(host, { title: 'Pending spot', status: 'pending' });

  assert.equal((await request(app).get('/api/favorites')).status, 401);
  assert.equal((await request(app).post(`/api/favorites/${spot._id}`).set(auth(driver))).status, 200);
  assert.equal((await request(app).post(`/api/favorites/${spot._id}`).set(auth(driver))).status, 200);
  const list = await request(app).get('/api/favorites').set(auth(driver)).expect(200);
  assert.equal(list.body.spots.length, 1);
  assert.equal(list.body.spots[0].title, 'Favorite spot');
  assert.equal((await request(app).post(`/api/favorites/${pending._id}`).set(auth(driver))).status, 404);
  assert.equal((await request(app).delete(`/api/favorites/${spot._id}`).set(auth(driver))).status, 200);
  assert.equal((await request(app).get('/api/favorites').set(auth(driver))).body.spots.length, 0);
});
