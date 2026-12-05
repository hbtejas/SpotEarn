const { SavedSearch } = require('../models');
const { notify } = require('../realtime');
const { toPaise, valuePaise } = require('../money');

function matches(search, spot) {
  const filters = search.filters || {};
  if (filters.city && String(filters.city).toLowerCase() !== String(spot.city || '').toLowerCase()) return false;
  if (filters.vehicleType && !(spot.vehicleTypes || []).includes(filters.vehicleType)) return false;
  if (filters.maxPrice && valuePaise(spot, 'pricePerHour') > toPaise(filters.maxPrice)) return false;
  if (filters.q) {
    const needle = String(filters.q).toLowerCase();
    const haystack = [spot.title, spot.address, spot.locality, spot.buildingName, spot.slotNo].filter(Boolean).join(' ').toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

async function notifyMatchingSavedSearches(spot) {
  if (!spot || spot.status !== 'approved' || !spot.isListed) return 0;
  const searches = await SavedSearch.find({ enabled: true }).limit(500);
  let sent = 0;
  for (const search of searches) {
    if (String(search.userId) === String(spot.hostId)) continue;
    if ((search.notifiedSpotIds || []).some((id) => String(id) === String(spot._id))) continue;
    if (!matches(search, spot)) continue;
    await notify(search.userId, {
      type: 'saved_search',
      title: 'New parking match',
      body: `${spot.title} in ${spot.locality || spot.city} is available at ₹${(valuePaise(spot, 'pricePerHour') / 100).toFixed(0)}/hr.`,
      data: { spotId: spot._id, savedSearchId: search._id },
    });
    await SavedSearch.updateOne({ _id: search._id }, { $addToSet: { notifiedSpotIds: spot._id }, $set: { lastNotifiedAt: new Date() } });
    sent += 1;
  }
  return sent;
}

module.exports = { notifyMatchingSavedSearches, matches };
