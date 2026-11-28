const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, reset, close, makeUser, makeSpot } = require('./helpers');
const { Spot, City, Locality, Building } = require('../src/models');
const { migrate } = require('../src/migrations/normalize');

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
