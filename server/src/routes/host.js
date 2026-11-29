const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { User, Spot, Booking, Payment, Payout, Notification } = require('../models');
const { moneyBreakdown, RUPEE } = require('../utils');
const { emitToUser } = require('../realtime');
const { recordPayout } = require('../services/ledger.service');
const config = require('../config');

router.get('/earnings', auth, async (req, res) => {
  const user = await User.findById(req.user.userId);
  const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
  const monthBookings = await Booking.find({ hostId: req.user.userId, status: 'checkedOut', checkedOutAt: { $gte: startOfMonth } });
  const monthEarning = RUPEE(monthBookings.reduce((s, b) => s + b.hostEarning, 0));
  const chart = {};
  for (const b of monthBookings) {
    const d = b.checkedOutAt.toISOString().slice(5, 10);
    chart[d] = (chart[d] || 0) + b.hostEarning;
  }
  const chartArr = Object.entries(chart).map(([date, amount]) => ({ date, amount })).sort();
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayBookings = await Booking.find({ hostId: req.user.userId, startTime: { $gte: todayStart } }).sort({ startTime: 1 }).populate('spotId', 'title slotNo').populate('driverId', 'name phone vehicleNumber');
  const pendingEscrow = RUPEE(await Payment.aggregate([{ $match: { status: 'escrow', bookingId: { $in: (await Booking.find({ hostId: req.user.userId }).distinct('_id')) } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]).then((r) => r[0]?.total || 0));
  const payments = await Payment.find({ userId: req.user.userId }).sort({ createdAt: -1 }).limit(50);
  const payouts = await Payout.find({ hostId: req.user.userId }).sort({ createdAt: -1 }).limit(20);
  res.json({
    walletBalance: user.walletBalance,
    monthEarning,
    chart: chartArr.length ? chartArr : [{ date: startOfMonth.toISOString().slice(5, 10), amount: 0 }],
    todayBookings: todayBookings.map((b) => ({ _id: b._id, spotTitle: b.spotId?.title, slotNo: b.spotId?.slotNo, driverName: b.driverId?.name, driverPhone: b.driverId?.phone, startTime: b.startTime, endTime: b.endTime, status: b.status, total: b.totalAmount, hostEarning: b.hostEarning })),
    totalBookings: await Booking.countDocuments({ hostId: req.user.userId }),
    pendingEscrow,
    transactions: payments.map((p) => ({ _id: p._id, amount: p.amount, status: p.status, method: p.method, createdAt: p.createdAt })),
    payouts: payouts.map((p) => ({ _id: p._id, amount: p.amount, upiId: p.upiId, status: p.status, createdAt: p.createdAt })),
  });
});

router.get('/bookings', auth, async (req, res) => {
  const bookings = await Booking.find({ hostId: req.user.userId }).sort({ startTime: -1 }).populate('spotId', 'title address slotNo photos').populate('driverId', 'name phone rating vehicleNumber');
  res.json({ bookings });
});

const payoutSchema = z.object({ amount: z.number().positive(), upiId: z.string().min(5) });
router.post('/payouts', auth, async (req, res) => {
  const parsed = payoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid amount and UPI ID required' } });
  const user = await User.findOneAndUpdate(
    { _id: req.user.userId, walletBalance: { $gte: parsed.data.amount } },
    { $inc: { walletBalance: -parsed.data.amount } },
    { new: true }
  );
  if (!user) return res.status(400).json({ error: { code: 'INSUFFICIENT_FUNDS', message: 'Wallet balance too low' } });
  const payout = await Payout.create({ hostId: req.user.userId, ...parsed.data });
  await recordPayout(payout);
  emitToUser(req.user.userId, 'wallet_updated', { walletBalance: user.walletBalance });
  res.json({ payout });
});

router.get('/payouts', auth, async (req, res) => {
  const payouts = await Payout.find({ hostId: req.user.userId }).sort({ createdAt: -1 });
  res.json({ payouts });
});

const topupSchema = z.object({ amount: z.number().positive().max(50000), method: z.enum(['upi', 'card']) });
router.post('/wallet/topup', auth, async (req, res) => {
  if (config.isProduction) return res.status(403).json({ error: { code: 'DEMO_ONLY', message: 'Use YouPI wallet top-up in production' } });
  const parsed = topupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid amount' } });
  const payment = await Payment.create({ userId: req.user.userId, method: parsed.data.method, amount: parsed.data.amount, status: 'released', meta: { reason: 'wallet topup' } });
  await User.findByIdAndUpdate(req.user.userId, { $inc: { walletBalance: parsed.data.amount } });
  const user = await User.findById(req.user.userId);
  emitToUser(req.user.userId, 'wallet_updated', { walletBalance: user.walletBalance });
  res.json({ payment, walletBalance: user.walletBalance });
});

module.exports = { router };
