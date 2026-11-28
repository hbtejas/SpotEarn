const { connect, close } = require('../db');
const { Spot, City, Locality, Building } = require('../models');

function slugName(value) {
  return String(value || 'Unspecified').trim();
}

async function migrate() {
  const spots = await Spot.find({});
  const cityCache = new Map();
  const localityCache = new Map();
  const buildingCache = new Map();
  let updated = 0;

  for (const spot of spots) {
    const cityName = slugName(spot.city);
    let city = cityCache.get(cityName);
    if (!city) {
      city = await City.findOneAndUpdate(
        { name: cityName },
        { $setOnInsert: { name: cityName, timezone: 'Asia/Kolkata', isActive: true } },
        { upsert: true, new: true }
      );
      cityCache.set(cityName, city);
    }

    const localityName = slugName(spot.locality || spot.buildingName || 'Central');
    const localityKey = `${city._id}:${localityName}`;
    let locality = localityCache.get(localityKey);
    if (!locality) {
      locality = await Locality.findOneAndUpdate(
        { cityId: city._id, name: localityName },
        { $setOnInsert: { cityId: city._id, name: localityName, center: { lat: spot.lat, lng: spot.lng }, isActive: true } },
        { upsert: true, new: true }
      );
      localityCache.set(localityKey, locality);
    }

    const buildingName = slugName(spot.buildingName || spot.title || 'Unassigned building');
    const buildingKey = `${city._id}:${locality._id}:${String(spot.hostId)}:${buildingName}`;
    let building = buildingCache.get(buildingKey);
    if (!building) {
      building = await Building.findOneAndUpdate(
        { cityId: city._id, hostId: spot.hostId, name: buildingName },
        {
          $setOnInsert: {
            cityId: city._id,
            localityId: locality._id,
            hostId: spot.hostId,
            name: buildingName,
            address: spot.address,
            location: spot.location || { type: 'Point', coordinates: [spot.lng, spot.lat] },
            lat: spot.lat,
            lng: spot.lng,
            capacity: spot.capacity || 1,
            autoSchedule: spot.autoSchedule,
            societyRules: spot.societyRules || [],
            status: spot.status,
          },
        },
        { upsert: true, new: true }
      );
      buildingCache.set(buildingKey, building);
    }

    const patch = {};
    if (!spot.cityId) patch.cityId = city._id;
    if (!spot.localityId) patch.localityId = locality._id;
    if (!spot.buildingId) patch.buildingId = building._id;
    if (!spot.timezone) patch.timezone = 'Asia/Kolkata';
    if (Object.keys(patch).length) {
      await Spot.updateOne({ _id: spot._id }, { $set: patch });
      updated += 1;
    }
  }

  console.log(`[migration] normalized ${spots.length} spots, updated ${updated}`);
  return { spots: spots.length, updated };
}

if (require.main === module) {
  connect()
    .then(migrate)
    .then(() => close())
    .then(() => process.exit(0))
    .catch(async (error) => {
      console.error('[migration] failed', error);
      await close();
      process.exit(1);
    });
}

module.exports = { migrate };
