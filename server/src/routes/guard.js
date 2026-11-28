const router = require('express').Router();
const { z } = require('zod');
const { Booking, Spot } = require('../models');
const { checkin } = require('../services/booking.service');
const { emitBooking, emitSpot } = require('../realtime');

router.get('/booking', async (req, res) => {
  const qr = String(req.query.qr || '').trim();
  if (!qr) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'QR token required' } });
  const booking = await Booking.findOne({ qrToken: qr }).populate('spotId', 'title address gateInstructions city').populate('driverId', 'name phone vehicleNumber').populate('hostId', 'name phone');
  if (!booking) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invalid pass' } });
  res.json({ booking });
});

router.post('/verify', async (req, res) => {
  const schema = z.object({ qrToken: z.string().min(1), otp: z.string().min(4).max(6), photo: z.string().optional(), guardName: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'QR and OTP required' } });
  try {
    const target = await Booking.findOne({ qrToken: parsed.data.qrToken });
    if (!target) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invalid pass' } });
    const booking = await checkin(target._id, { otp: parsed.data.otp, photo: parsed.data.photo });
    res.json({ booking, verified: true, message: 'Entry verified' });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

module.exports = { router };
