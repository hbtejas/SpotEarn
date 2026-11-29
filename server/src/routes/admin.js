const router = require('express').Router();
const { z } = require('zod');
const { auth, publicUser } = require('./auth');
const { hasPermission, requirePermission, requireAnyPermission } = require('../permissions');
const { recordAudit } = require('../services/audit.service');
const { User, Spot, Booking, Dispute, Payment } = require('../models');
const { RUPEE, escapeRegex } = require('../utils');

function adminOnly(req, res, next) {
  if (!req.user || !hasPermission(req.user, 'admin:access')) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin only' } });
  next();
}

router.get('/stats', auth, adminOnly, requirePermission('admin:read'), async (req, res) => {
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const activeBookingIds = await Booking.find({ status: { $in: ['confirmed', 'checkedIn'] } }).distinct('_id');
  const todayRevenueAgg = await Payment.aggregate([{ $match: { status: 'released', bookingId: { $ne: null }, createdAt: { $gte: todayStart } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
  const totalRevenueAgg = await Payment.aggregate([{ $match: { status: 'released', bookingId: { $ne: null } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
  const todayRevenue = RUPEE(todayRevenueAgg[0]?.total || 0);
  res.json({
    totalUsers: await User.countDocuments(),
    totalSpots: await Spot.countDocuments(),
    activeSpots: await Spot.countDocuments({ isListed: true, status: 'approved' }),
    liveBookings: activeBookingIds.length,
    todayRevenue,
    totalRevenue: RUPEE(totalRevenueAgg[0]?.total || 0),
    pendingApprovals: await Spot.countDocuments({ status: 'pending' }),
    disputes: await Dispute.countDocuments({ status: 'open' }),
    recentBookings: await Booking.find().sort({ createdAt: -1 }).limit(8).populate('spotId', 'title').populate('driverId', 'name').populate('hostId', 'name'),
  });
});

router.get('/spots', auth, adminOnly, requirePermission('admin:read'), async (req, res) => {
  const status = req.query.status || 'pending';
  const q = req.query.q ? { $or: [{ title: new RegExp(escapeRegex(req.query.q), 'i') }, { address: new RegExp(escapeRegex(req.query.q), 'i') }, { buildingName: new RegExp(escapeRegex(req.query.q), 'i') }] } : {};
  const spots = await Spot.find({ ...q, ...(status !== 'all' ? { status } : {}) }).sort({ createdAt: -1 }).limit(100).populate('hostId', 'name phone');
  res.json({ spots: spots.map((s) => ({ ...s.toJSON(), host: s.hostId })) });
});

router.patch('/spots/:id/approve', auth, adminOnly, requirePermission('spots:approve'), async (req, res) => {
  const spot = await Spot.findById(req.params.id);
  if (!spot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  const before = spot.status;
  spot.status = req.body.status === 'rejected' ? 'rejected' : 'approved';
  await spot.save();
  await recordAudit(req, 'spot.approve', 'spot', spot._id, { status: before }, { status: spot.status });
  res.json({ spot });
});

router.get('/users', auth, adminOnly, requirePermission('admin:read'), async (req, res) => {
  const q = req.query.q ? { $or: [{ name: new RegExp(escapeRegex(req.query.q), 'i') }, { phone: new RegExp(escapeRegex(req.query.q), 'i') }] } : {};
  const users = await User.find(q).sort({ createdAt: -1 }).limit(100);
  res.json({ users });
});

router.patch('/users/:id/block', auth, adminOnly, requirePermission('users:block'), async (req, res) => {
  const before = await User.findById(req.params.id);
  const user = await User.findByIdAndUpdate(req.params.id, { blocked: req.body.blocked }, { new: true });
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  await recordAudit(req, 'user.block', 'user', user._id, { blocked: before?.blocked }, { blocked: user.blocked });
  res.json({ user: publicUser(user) });
});

router.get('/bookings/live', auth, adminOnly, requirePermission('admin:read'), async (req, res) => {
  const bookings = await Booking.find({ status: { $in: ['confirmed', 'checkedIn', 'hold'] } }).sort({ startTime: 1 }).populate('spotId', 'title address lat lng city').populate('driverId', 'name phone').populate('hostId', 'name');
  res.json({ bookings });
});

router.get('/disputes', auth, adminOnly, requirePermission('admin:read'), async (req, res) => {
  const disputes = await Dispute.find().sort({ createdAt: -1 }).limit(100).populate('bookingId').populate('raisedBy', 'name');
  res.json({ disputes });
});

router.patch('/disputes/:id', auth, adminOnly, requireAnyPermission(['disputes:resolve', 'finance:refund']), async (req, res) => {
  const dispute = await Dispute.findById(req.params.id);
  if (!dispute) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dispute not found' } });
  const schema = z.object({ status: z.enum(['resolved', 'rejected']), refundAmount: z.number().optional(), adminNote: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  dispute.status = parsed.data.status;
  dispute.adminNote = parsed.data.adminNote || dispute.adminNote;
  dispute.resolvedAt = new Date();
  if (parsed.data.status === 'resolved' && parsed.data.refundAmount > 0) {
    dispute.refundAmount = parsed.data.refundAmount;
    const booking = await Booking.findById(dispute.bookingId);
    await Payment.create({ bookingId: dispute.bookingId, userId: booking.driverId, method: 'wallet', amount: parsed.data.refundAmount, status: 'refunded', meta: { reason: 'dispute refund' } });
    await User.findByIdAndUpdate(booking.driverId, { $inc: { walletBalance: parsed.data.refundAmount } });
  }
  await dispute.save();
  await recordAudit(req, 'dispute.resolve', 'dispute', dispute._id, null, { status: dispute.status, refundAmount: dispute.refundAmount });
  res.json({ dispute });
});

router.get('/audit', auth, adminOnly, requirePermission('audit:read'), async (req, res) => {
  const { AuditEvent } = require('../models');
  const events = await AuditEvent.find().sort({ createdAt: -1 }).limit(100).populate('actorId', 'name phone');
  res.json({ events });
});

module.exports = { router, adminOnly };
