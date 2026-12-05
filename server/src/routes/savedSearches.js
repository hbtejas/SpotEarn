const router = require('express').Router();
const { z } = require('zod');
const { SavedSearch } = require('../models');
const { auth } = require('./auth');

const schema = z.object({
  label: z.string().max(80).optional(),
  city: z.string().max(80).optional(),
  q: z.string().max(120).optional(),
  type: z.string().max(30).optional(),
  maxPrice: z.number().positive().max(100000).optional(),
  vehicleType: z.string().max(30).optional(),
});

router.get('/', auth, async (req, res) => {
  const searches = await SavedSearch.find({ userId: req.user.userId, enabled: true }).sort({ createdAt: -1 }).limit(50);
  res.json({ searches });
});

router.post('/', auth, async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid saved search' } });
  if (await SavedSearch.countDocuments({ userId: req.user.userId, enabled: true }) >= 20) {
    return res.status(400).json({ error: { code: 'LIMIT_REACHED', message: 'You can keep up to 20 saved searches' } });
  }
  const search = await SavedSearch.create({
    userId: req.user.userId,
    label: parsed.data.label || parsed.data.q || parsed.data.city || 'Saved search',
    filters: {
      city: parsed.data.city,
      q: parsed.data.q,
      type: parsed.data.type,
      maxPrice: parsed.data.maxPrice,
      vehicleType: parsed.data.vehicleType,
    },
  });
  res.status(201).json({ search });
});

router.delete('/:id', auth, async (req, res) => {
  await SavedSearch.deleteOne({ _id: req.params.id, userId: req.user.userId });
  res.json({ deleted: true });
});

module.exports = { router };
