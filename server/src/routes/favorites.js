const router = require('express').Router();
const { User, Spot } = require('../models');
const { auth } = require('./auth');

router.get('/', auth, async (req, res) => {
  const user = await User.findById(req.user.userId).select('favoriteSpotIds');
  const spots = await Spot.find({ _id: { $in: user?.favoriteSpotIds || [] } }).select('title address city locality slotNo pricePerHour pricePerHourPaise photos rating reviewCount isListed status');
  res.json({ spots });
});

router.post('/:spotId', auth, async (req, res) => {
  const spot = await Spot.findOne({ _id: req.params.spotId, status: 'approved' });
  if (!spot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  await User.updateOne({ _id: req.user.userId }, { $addToSet: { favoriteSpotIds: spot._id } });
  res.json({ saved: true, spotId: spot._id });
});

router.delete('/:spotId', auth, async (req, res) => {
  await User.updateOne({ _id: req.user.userId }, { $pull: { favoriteSpotIds: req.params.spotId } });
  res.json({ saved: false, spotId: req.params.spotId });
});

module.exports = { router };
