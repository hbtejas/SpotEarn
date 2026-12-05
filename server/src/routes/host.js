const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { User, Spot, Booking, Payment, Payout, Notification } = require('../models');
const { fromPaise, toPaise, valuePaise } = require('../money');
const { emitToUser } = require('../realtime');
const { recordPayout, recordTopup } = require('../services/ledger.service');
const { withTransaction } = require('../services/transaction');
const config = require('../config');
const { requirePermission, requireAnyPermission } = require('../permissions');
const { attachScope, bookingScopeFilter } = require('../middleware/scope');

router.get('/earnings', auth, attachScope, requireAnyPermission(['earnings:read', 'bookings:read']), async (req, res) => {
  const user = await User.findById(req.user.userId);
  const scopeFilter = bookingScopeFilter(req);
  const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
  const monthBookings = await Booking.find({ ...scopeFilter, status: 'checkedOut', checkedOutAt: { $gte: startOfMonth } });
  const monthEarningPaise = monthBookings.reduce((sum, b) => sum + valuePaise(b, 'hostEarning'), 0);
  const chart = {};
  for (const b of monthBookings) {
    const d = b.checkedOutAt.toISOString().slice(5, 10);
    chart[d] = (chart[d] || 0) + valuePaise(b, 'hostEarning');
  }
  const chartArr = Object.entries(chart).map(([date, amountPaise]) => ({ date, amount: fromPaise(amountPaise) })).sort();
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayBookings = await Booking.find({ ...scopeFilter, startTime: { $gte: todayStart } }).sort({ startTime: 1 }).populate('spotId', 'title slotNo').populate('driverId', 'name phone vehicleNumber');
  const hostBookingIds = await Booking.find(scopeFilter).distinct('_id');
  const pendingEscrowAgg = await Payment.aggregate([{ $match: { status: 'escrow', bookingId: { $in: hostBookingIds } } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
  const payments = await Payment.find({ userId: req.user.userId }).sort({ createdAt: -1 }).limit(50);
  const payouts = await Payout.find({ hostId: req.user.userId }).sort({ createdAt: -1 }).limit(20);
  res.json({
    walletBalance: fromPaise(valuePaise(user, 'walletBalance')),
    monthEarning: fromPaise(monthEarningPaise),
    chart: chartArr.length ? chartArr : [{ date: startOfMonth.toISOString().slice(5, 10), amount: 0 }],
    todayBookings: todayBookings.map((b) => ({
      _id: b._id,
      spotTitle: b.spotId?.title,
      slotNo: b.spotId?.slotNo,
      driverName: b.driverId?.name,
      driverPhone: b.driverId?.phone,
      startTime: b.startTime,
      endTime: b.endTime,
      status: b.status,
      total: fromPaise(valuePaise(b, 'totalAmount')),
      hostEarning: fromPaise(valuePaise(b, 'hostEarning')),
    })),
    totalBookings: await Booking.countDocuments(scopeFilter),
    pendingEscrow: fromPaise(pendingEscrowAgg[0]?.total || 0),
    transactions: payments.map((p) => ({ _id: p._id, amount: fromPaise(valuePaise(p, 'amount')), status: p.status, method: p.method, createdAt: p.createdAt })),
    payouts: payouts.map((p) => ({ _id: p._id, amount: fromPaise(valuePaise(p, 'amount')), upiId: p.upiId, status: p.status, createdAt: p.createdAt })),
  });
});

router.get('/bookings', auth, attachScope, requirePermission('bookings:read'), async (req, res) => {
  const bookings = await Booking.find(bookingScopeFilter(req)).sort({ startTime: -1 }).populate('spotId', 'title address slotNo photos').populate('driverId', 'name phone rating vehicleNumber');
  res.json({ bookings });
});

const payoutSchema = z.object({
  amount: z.number().positive(),
  upiId: z.string().regex(/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/, 'Enter a valid UPI ID'),
});
router.post('/payouts', auth, requirePermission('earnings:read'), async (req, res) => {
  const parsed = payoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid amount and UPI ID required' } });
  const amountPaise = toPaise(parsed.data.amount, 'payout amount');
  if (amountPaise < config.payoutMinPaise) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Minimum payout is ₹${fromPaise(config.payoutMinPaise)}` } });
  const idempotencyKey = String(req.headers['idempotency-key'] || '').trim().slice(0, 120) || undefined;
  try {
    const outcome = await withTransaction(async (session) => {
      if (idempotencyKey) {
        const existing = await Payout.findOne({ hostId: req.user.userId, idempotencyKey }).session(session);
        if (existing) {
          const current = await User.findById(req.user.userId).session(session);
          return { payout: existing, walletBalance: valuePaise(current, 'walletBalance'), duplicate: true };
        }
      }
      const open = await Payout.findOne({ hostId: req.user.userId, status: { $in: ['requested', 'approved', 'processing'] } }).session(session);
      if (open) throw Object.assign(new Error('A payout request is already open'), { status: 409, code: 'PAYOUT_ALREADY_OPEN' });
      const user = await User.findOneAndUpdate(
        { _id: req.user.userId, walletBalancePaise: { $gte: amountPaise } },
        { $inc: { walletBalancePaise: -amountPaise, walletBalance: -fromPaise(amountPaise) } },
        { new: true, session }
      );
      if (!user) throw Object.assign(new Error('Wallet balance too low'), { status: 400, code: 'INSUFFICIENT_FUNDS' });
      const [payout] = await Payout.create([{
        hostId: req.user.userId,
        amount: fromPaise(amountPaise),
        amountPaise,
        upiId: parsed.data.upiId,
        provider: config.payoutProvider,
        idempotencyKey,
      }], { session });
      await recordPayout(payout, session);
      return { payout, walletBalance: valuePaise(user, 'walletBalance'), duplicate: false };
    });
    if (!outcome.duplicate) emitToUser(req.user.userId, 'wallet_updated', { walletBalance: fromPaise(outcome.walletBalance) });
    res.json({ payout: outcome.payout });
  } catch (error) {
    res.status(error.status || 500).json({ error: { code: error.code || 'ERROR', message: error.message } });
  }
});

router.get('/payouts', auth, requirePermission('earnings:read'), async (req, res) => {
  const payouts = await Payout.find({ hostId: req.user.userId }).sort({ createdAt: -1 });
  res.json({ payouts });
});

const topupSchema = z.object({ amount: z.number().positive().max(50000), method: z.enum(['upi', 'card']) });
router.post('/wallet/topup', auth, async (req, res) => {
  if (config.isProduction) return res.status(403).json({ error: { code: 'DEMO_ONLY', message: 'Use YouPI wallet top-up in production' } });
  const parsed = topupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid amount' } });
  const amountPaise = toPaise(parsed.data.amount, 'top-up amount');
  const outcome = await withTransaction(async (session) => {
    const [payment] = await Payment.create([{
      userId: req.user.userId,
      method: parsed.data.method,
      amount: fromPaise(amountPaise),
      amountPaise,
      expectedAmountPaise: amountPaise,
      status: 'released',
      meta: { reason: 'wallet topup' },
    }], { session });
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { $inc: { walletBalancePaise: amountPaise, walletBalance: fromPaise(amountPaise) } },
      { new: true, session }
    );
    await recordTopup(payment, session);
    return { payment, walletBalance: valuePaise(user, 'walletBalance') };
  });
  emitToUser(req.user.userId, 'wallet_updated', { walletBalance: fromPaise(outcome.walletBalance) });
  res.json({ payment: outcome.payment, walletBalance: fromPaise(outcome.walletBalance) });
});

module.exports = { router };
