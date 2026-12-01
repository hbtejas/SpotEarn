const router = require('express').Router();
const { z } = require('zod');
const { Booking, Spot } = require('../models');
const { checkin } = require('../services/booking.service');
const { emitBooking, emitSpot } = require('../realtime');
const { attachGuardScope, canAccessBooking } = require('../middleware/scope');

router.get('/booking', attachGuardScope, async (req, res) => {
  const qr = String(req.query.qr || '').trim();
  if (!qr) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'QR token required' } });
  const booking = await Booking.findOne({ qrToken: qr }).populate('spotId', 'title address gateInstructions city buildingId organizationId').populate('driverId', 'name phone vehicleNumber').populate('hostId', 'name phone');
  if (!booking) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invalid pass' } });
  if (!(await canAccessBooking(req, booking, booking.spotId))) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed for this building' } });
  res.json({ booking });
});

router.post('/verify', attachGuardScope, async (req, res) => {
  const schema = z.object({ qrToken: z.string().min(1), otp: z.string().min(4).max(6), photo: z.string().optional(), guardName: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'QR and OTP required' } });
  try {
    const target = await Booking.findOne({ qrToken: parsed.data.qrToken }).populate('spotId', 'buildingId organizationId');
    if (!target) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invalid pass' } });
    if (!(await canAccessBooking(req, target, target.spotId))) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed for this building' } });
    const booking = await checkin(target._id, { otp: parsed.data.otp, photo: parsed.data.photo });
    res.json({ booking, verified: true, message: 'Entry verified' });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

module.exports = { router };
