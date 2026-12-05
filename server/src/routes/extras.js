const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { Notification, Dispute, Booking } = require('../models');
const { attachScope, canAccessBooking } = require('../middleware/scope');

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
router.post('/disputes', auth, attachScope, async (req, res) => {
  const parsed = disputeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Select a valid reason' } });
  const booking = await Booking.findById(parsed.data.bookingId).populate('spotId', 'buildingId organizationId');
  if (!booking) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Booking not found' } });
  if (!(await canAccessBooking(req, booking, booking.spotId))) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } });
  const dispute = await Dispute.create({ ...parsed.data, raisedBy: req.user.userId });
  res.json({ dispute });
});

router.get('/disputes/my', auth, async (req, res) => {
  const disputes = await Dispute.find({ raisedBy: req.user.userId }).sort({ createdAt: -1 });
  res.json({ disputes });
});

module.exports = { router };
