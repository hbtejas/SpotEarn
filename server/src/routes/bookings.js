const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { Booking, Message } = require('../models');
const { createHold, confirmBooking, checkin, checkout, cancelBooking, extendBooking, hostEarlyReturn, addReview } = require('../services/booking.service');
const { emitBooking } = require('../realtime');
const { idempotency } = require('../middleware/idempotency');
const { hasPermission } = require('../permissions');

async function participant(req, res) {
  const booking = await Booking.findById(req.params.id);
  if (!booking) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Booking not found' } }); return null; }
  const allowed = [String(booking.driverId), String(booking.hostId)].includes(String(req.user.userId)) || hasPermission(req.user, 'admin:access');
  if (!allowed) { res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } }); return null; }
  return booking;
}

router.post('/hold', auth, idempotency('booking:hold'), async (req, res) => {
  const schema = z.object({ spotId: z.string().min(1), startTime: z.string().min(1), endTime: z.string().min(1), type: z.enum(['hourly', 'fullDay', 'monthly']), vehicleNumber: z.string().optional(), autoRenew: z.boolean().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  try {
    const booking = await createHold(req.user.userId, parsed.data);
    const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
    res.json({ booking: populated, holdExpiresAt: booking.holdExpiresAt });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/confirm', auth, idempotency('booking:confirm'), async (req, res) => {
  const schema = z.object({
    bookingId: z.string().min(1),
    method: z.enum(['upi', 'card', 'wallet', 'razorpay']).default('wallet'),
    simulate: z.enum(['success', 'failure']).optional(),
    razorpayOrderId: z.string().optional(),
    razorpayPaymentId: z.string().optional(),
    razorpaySignature: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  try {
    const { booking, payment } = await confirmBooking(req.user.userId, parsed.data.bookingId, parsed.data);
    res.json({ booking, payment });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.get('/my', auth, async (req, res) => {
  const bookings = await Booking.find({ driverId: req.user.userId }).sort({ startTime: -1 }).populate('spotId').populate('hostId', 'name rating').populate('driverId', 'name phone');
  res.json({ bookings });
});

router.get('/:id', auth, async (req, res) => {
  const booking = await Booking.findById(req.params.id).populate('spotId').populate('driverId', 'name phone vehicleNumber').populate('hostId', 'name phone rating');
  if (!booking) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Booking not found' } });
  const driverId = String(booking.driverId?._id || booking.driverId);
  const hostId = String(booking.hostId?._id || booking.hostId);
  if (![driverId, hostId].includes(String(req.user.userId)) && req.user.role !== 'admin') {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } });
  }
  res.json({ booking });
});

router.post('/:id/checkin', auth, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  if (String(booking.driverId) !== String(req.user.userId) && req.user.role !== 'admin') return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Only the driver can check in here' } });
  const schema = z.object({ otp: z.string().optional(), photo: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  try {
    const booking = await checkin(req.params.id, parsed.data);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/:id/checkout', auth, idempotency('booking:checkout'), async (req, res) => {
  const authBooking = await participant(req, res);
  if (!authBooking) return;
  try {
    const booking = await checkout(req.params.id, req.body || {});
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/:id/extend', auth, idempotency('booking:extend'), async (req, res) => {
  const schema = z.object({ minutes: z.enum([30, 60]) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Choose 30 or 60 minutes' } });
  try {
    const booking = await extendBooking(req.params.id, req.user.userId, parsed.data.minutes);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/:id/cancel', auth, idempotency('booking:cancel'), async (req, res) => {
  try {
    const booking = await cancelBooking(req.params.id, req.user.userId, req.user.role);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/:id/host-early-return', auth, async (req, res) => {
  try {
    const booking = await hostEarlyReturn(req.params.id, req.user.userId);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.get('/:id/messages', auth, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  const messages = await Message.find({ bookingId: req.params.id }).sort({ createdAt: 1 }).populate('senderId', 'name');
  res.json({ messages });
});

router.post('/:id/messages', auth, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  const schema = z.object({ text: z.string().min(1).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Message required' } });
  const msg = await Message.create({ bookingId: req.params.id, senderId: req.user.userId, text: parsed.data.text });
  emitBooking({ _id: req.params.id }, 'new_message');
  res.json({ message: msg });
});

router.post('/:id/review', auth, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  const schema = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(500).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Rating 1-5 required' } });
  try {
    const review = await addReview(req.params.id, req.user.userId, parsed.data);
    res.json({ review });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

module.exports = { router };
