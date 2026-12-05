const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { Booking, Message, Payment } = require('../models');
const { fromPaise, valuePaise } = require('../money');
const { createHold, confirmBooking, checkin, checkout, cancelBooking, extendBooking, hostEarlyReturn, addReview } = require('../services/booking.service');
const { emitBooking } = require('../realtime');
const { idempotency } = require('../middleware/idempotency');
const { hasPermission } = require('../permissions');
const { attachScope, canAccessBooking } = require('../middleware/scope');

async function participant(req, res) {
  const booking = await Booking.findById(req.params.id).populate('spotId', 'buildingId organizationId hostId');
  if (!booking) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Booking not found' } }); return null; }
  if (!(await canAccessBooking(req, booking, booking.spotId))) { res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } }); return null; }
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
    method: z.enum(['wallet']).default('wallet'),
    simulate: z.enum(['success', 'failure']).optional(),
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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function inr(paise) {
  return `₹${fromPaise(paise).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

router.get('/:id/receipt', auth, attachScope, async (req, res) => {
  const access = await participant(req, res);
  if (!access) return;
  const booking = await Booking.findById(access._id)
    .populate('spotId', 'title address city locality slotNo buildingName')
    .populate('hostId', 'name phone')
    .populate('driverId', 'name phone vehicleNumber')
    .lean();
  const payment = await Payment.findOne({ bookingId: booking._id, status: { $in: ['escrow', 'released', 'refunded'] } }).sort({ createdAt: -1 }).lean();
  const fmt = (date) => new Date(date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const rows = [
    ['Base parking', valuePaise(booking, 'baseAmount')],
    ['Platform fee', valuePaise(booking, 'commission')],
    ['GST', valuePaise(booking, 'gst')],
  ];
  if (valuePaise(booking, 'overstayAmount') > 0) rows.push(['Overstay', valuePaise(booking, 'overstayAmount')]);
  if (valuePaise(booking, 'refundAmount') > 0) rows.push(['Refunded', -valuePaise(booking, 'refundAmount')]);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SpotEarn receipt ${escapeHtml(booking._id)}</title><style>
  body{font-family:ui-sans-serif,system-ui,sans-serif;color:#111;max-width:720px;margin:0 auto;padding:32px;line-height:1.5}header{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #111;padding-bottom:16px}h1{font-size:24px;margin:0}.muted{color:#666;font-size:12px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:24px 0}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{padding:8px 0;border-bottom:1px solid #ddd;text-align:left}td:last-child,th:last-child{text-align:right}.total{font-weight:700;font-size:18px;border-top:2px solid #111}.badge{display:inline-block;background:#F0F9F2;border:1px solid #1FA637;border-radius:999px;padding:2px 10px;font-size:11px;font-weight:700}button{margin-top:24px;background:#111;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:700;cursor:pointer}@media print{button{display:none}body{padding:0}}</style></head><body>
  <header><div><h1>SpotEarn</h1><p class="muted">Parking receipt</p></div><div style="text-align:right"><span class="badge">${escapeHtml(booking.status)}</span><p class="muted">#${escapeHtml(String(booking._id).slice(-8).toUpperCase())}</p></div></header>
  <div class="grid"><div><p class="muted">Parking</p><strong>${escapeHtml(booking.spotId?.title || 'Parking spot')}</strong><br>${escapeHtml(booking.spotId?.buildingName || '')}<br>${escapeHtml(booking.spotId?.address || '')}<br>${escapeHtml(booking.spotId?.city || '')}</div><div><p class="muted">Booking</p>${escapeHtml(fmt(booking.startTime))}<br>to ${escapeHtml(fmt(booking.endTime))}<br><br><strong>${escapeHtml(booking.driverId?.name || 'Driver')}</strong><br>${escapeHtml(booking.driverId?.vehicleNumber || '')}</div></div>
  <p class="muted">Host: ${escapeHtml(booking.hostId?.name || 'Host')} · Payment: ${escapeHtml(payment?.method || 'wallet')} · ${escapeHtml(payment?.status || 'n/a')}</p>
  <table><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody>${rows.map(([label, paise]) => `<tr><td>${escapeHtml(label)}</td><td>${inr(Math.abs(paise))}${paise < 0 ? ' (refund)' : ''}</td></tr>`).join('')}<tr class="total"><td>Total</td><td>${inr(valuePaise(booking, 'totalAmount'))}</td></tr></tbody></table>
  <p class="muted">Generated ${escapeHtml(fmt(new Date()))}. This is a system-generated receipt. Keep it for your records.</p><button onclick="window.print()">Print / save as PDF</button>
  </body></html>`;
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(html);
});

router.get('/:id', auth, attachScope, async (req, res) => {
  const access = await participant(req, res);
  if (!access) return;
  const booking = await Booking.findById(req.params.id).populate('spotId').populate('driverId', 'name phone vehicleNumber').populate('hostId', 'name phone rating');
  res.json({ booking });
});

router.post('/:id/checkin', auth, attachScope, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  if (String(booking.driverId) !== String(req.user.userId) && !hasPermission(req.user, 'admin:access')) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Only the driver can check in here' } });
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

router.post('/:id/checkout', auth, attachScope, idempotency('booking:checkout'), async (req, res) => {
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
  const schema = z.object({ minutes: z.number().int().refine((value) => value === 30 || value === 60, 'Choose 30 or 60 minutes') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Choose 30 or 60 minutes' } });
  try {
    const booking = await extendBooking(req.params.id, req.user.userId, parsed.data.minutes);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/:id/cancel', auth, attachScope, idempotency('booking:cancel'), async (req, res) => {
  const access = await participant(req, res);
  if (!access) return;
  try {
    const effectiveRole = hasPermission(req.user, 'admin:access') ? 'admin' : req.user.role;
    const booking = await cancelBooking(req.params.id, req.user.userId, effectiveRole);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.post('/:id/host-early-return', auth, attachScope, async (req, res) => {
  const access = await participant(req, res);
  if (!access) return;
  try {
    const booking = await hostEarlyReturn(req.params.id, req.user.userId);
    res.json({ booking });
  } catch (err) {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }
});

router.get('/:id/messages', auth, attachScope, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  const messages = await Message.find({ bookingId: req.params.id }).sort({ createdAt: 1 }).populate('senderId', 'name');
  res.json({ messages });
});

router.post('/:id/messages', auth, attachScope, async (req, res) => {
  const booking = await participant(req, res);
  if (!booking) return;
  const schema = z.object({ text: z.string().min(1).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Message required' } });
  const msg = await Message.create({ bookingId: req.params.id, senderId: req.user.userId, text: parsed.data.text });
  emitBooking({ _id: req.params.id }, 'new_message');
  res.json({ message: msg });
});

router.post('/:id/review', auth, attachScope, async (req, res) => {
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
