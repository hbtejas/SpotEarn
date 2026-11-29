const router = require('express').Router();
const { City, Locality, Building, Spot } = require('../models');

router.get('/cities', async (req, res) => {
  const cities = await City.find({ isActive: true }).sort({ name: 1 });
  res.json({ cities });
});

router.get('/cities/:id/localities', async (req, res) => {
  const localities = await Locality.find({ cityId: req.params.id, isActive: true }).sort({ name: 1 });
  res.json({ localities });
});

router.get('/buildings/:id', async (req, res) => {
  const building = await Building.findById(req.params.id).populate('cityId', 'name timezone').populate('localityId', 'name');
  if (!building || building.status !== 'approved') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Building not found' } });
  const spots = await Spot.find({ buildingId: building._id, status: 'approved', isListed: true }).select('title slotNo pricePerHour capacity photos amenities');
  res.json({ building, spots });
});

module.exports = { router };
