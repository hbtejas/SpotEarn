const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { Notification, Dispute } = require('../models');

router.get('/notifications', auth, async (req, res) => {
  const notifications = await Notification.find({ userId: req.user.userId }).sort({ createdAt: -1 }).limit(50);
  const unread = notifications.filter((n) => !n.read).length;
  res.json({ notifications, unread });
});

router.patch('/notifications/read', auth, async (req, res) => {
  await Notification.updateMany({ userId: req.user.userId, read: false }, { $set: { read: true } });
  res.json({ ok: true });
});

const disputeSchema = z.object({ bookingId: z.string().min(1), reason: z.enum(['overstay', 'wrongSpot', 'gateDenied', 'damage', 'other']), description: z.string().max(1000).optional() });
router.post('/disputes', auth, async (req, res) => {
  const parsed = disputeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Select a valid reason' } });
  const dispute = await Dispute.create({ ...parsed.data, raisedBy: req.user.userId });
  res.json({ dispute });
});

router.get('/disputes/my', auth, async (req, res) => {
  const disputes = await Dispute.find({ raisedBy: req.user.userId }).sort({ createdAt: -1 });
  res.json({ disputes });
});

module.exports = { router };
