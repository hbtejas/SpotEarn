const router = require('express').Router();
const { z } = require('zod');
const { publicUser } = require('./auth');
const { hasPermission, requirePermission, requireAnyPermission } = require('../permissions');
const { adminAuth } = require('../middleware/adminSession');
const { recordAudit } = require('../services/audit.service');
const { User, Spot, Booking, Dispute, Payment, Payout } = require('../models');
const { notify } = require('../realtime');
const { fromPaise, toPaise, valuePaise } = require('../money');
const { escapeRegex } = require('../utils');
const { recordRefund, recordPayoutReversal, recordPayoutSettlement } = require('../services/ledger.service');
const { withTransaction } = require('../services/transaction');
const { failAt } = require('../testing/faults');
const { attachScope, isGlobalView, canAccessSpot, canAccessBooking, spotScopeFilter, bookingScopeFilter, scopedUserIds } = require('../middleware/scope');
const payoutProvider = require('../services/payout.service');
const { reconcile } = require('../services/reconciliation.service');
const { notifyMatchingSavedSearches } = require('../services/saved-search.service');
const { riskSignals } = require('../services/risk.service');

router.use(adminAuth);

function adminOnly(req, res, next) {
  if (!req.user || !hasPermission(req.user, 'admin:access')) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin only' } });
  next();
}

function idFilter(ids) {
  return ids ? { _id: { $in: ids } } : {};
}

function payoutActor(req) {
  return req.user?.source === 'oidc' ? undefined : req.user?.userId;
}

router.get('/stats', adminOnly, attachScope, requirePermission('admin:read'), async (req, res) => {
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const globalView = isGlobalView(req);
  const userIds = await scopedUserIds(req);
  const spotFilter = globalView ? {} : spotScopeFilter(req);
  const bookingFilter = globalView ? {} : bookingScopeFilter(req);
  const scopeBookingIds = globalView ? null : await Booking.find(bookingFilter).distinct('_id');
  const activeBookingIds = await Booking.find({ ...bookingFilter, status: { $in: ['confirmed', 'checkedIn'] } }).distinct('_id');
  const revenueMatch = { status: 'released', bookingId: { $ne: null } };
  if (scopeBookingIds) revenueMatch.bookingId = { $in: scopeBookingIds };
  const todayRevenueAgg = await Payment.aggregate([{ $match: { ...revenueMatch, createdAt: { $gte: todayStart } } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
  const totalRevenueAgg = await Payment.aggregate([{ $match: revenueMatch }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
  const todayRevenue = fromPaise(todayRevenueAgg[0]?.total || 0);
  res.json({
    totalUsers: await User.countDocuments(idFilter(userIds)),
    totalSpots: await Spot.countDocuments(spotFilter),
    activeSpots: await Spot.countDocuments({ ...spotFilter, isListed: true, status: 'approved' }),
    liveBookings: activeBookingIds.length,
    todayRevenue,
    totalRevenue: fromPaise(totalRevenueAgg[0]?.total || 0),
    pendingApprovals: await Spot.countDocuments({ ...spotFilter, status: 'pending' }),
    disputes: await Dispute.countDocuments(scopeBookingIds ? { bookingId: { $in: scopeBookingIds }, status: 'open' } : { status: 'open' }),
    recentBookings: await Booking.find(bookingFilter).sort({ createdAt: -1 }).limit(8).populate('spotId', 'title').populate('driverId', 'name').populate('hostId', 'name'),
  });
});

router.get('/spots', adminOnly, attachScope, requirePermission('admin:read'), async (req, res) => {
  const status = req.query.status || 'pending';
  const q = req.query.q ? { $or: [{ title: new RegExp(escapeRegex(req.query.q), 'i') }, { address: new RegExp(escapeRegex(req.query.q), 'i') }, { buildingName: new RegExp(escapeRegex(req.query.q), 'i') }] } : {};
  const scopeFilter = isGlobalView(req) ? {} : spotScopeFilter(req);
  const spots = await Spot.find({ ...q, ...scopeFilter, ...(status !== 'all' ? { status } : {}) }).sort({ createdAt: -1 }).limit(100).populate('hostId', 'name phone');
  res.json({ spots: spots.map((s) => ({ ...s.toJSON(), host: s.hostId })) });
});

router.patch('/spots/:id/approve', adminOnly, attachScope, requirePermission('spots:approve'), async (req, res) => {
  const spot = await Spot.findById(req.params.id);
  if (!spot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  if (!isGlobalView(req) && !canAccessSpot(req, spot)) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } });
  const before = spot.status;
  spot.status = req.body.status === 'rejected' ? 'rejected' : 'approved';
  await spot.save();
  await recordAudit(req, 'spot.approve', 'spot', spot._id, { status: before }, { status: spot.status });
  if (spot.status === 'approved' && spot.isListed) notifyMatchingSavedSearches(spot).catch((error) => console.error('[saved-search]', error.message));
  res.json({ spot });
});

router.get('/users', adminOnly, attachScope, requirePermission('admin:read'), async (req, res) => {
  const q = req.query.q ? { $or: [{ name: new RegExp(escapeRegex(req.query.q), 'i') }, { phone: new RegExp(escapeRegex(req.query.q), 'i') }] } : {};
  const users = await User.find({ ...q, ...idFilter(await scopedUserIds(req)) }).sort({ createdAt: -1 }).limit(100);
  res.json({ users });
});

router.patch('/users/:id/block', adminOnly, attachScope, requirePermission('users:block'), async (req, res) => {
  const before = isGlobalView(req) ? await User.findById(req.params.id) : await User.findOne({ _id: req.params.id, ...idFilter(await scopedUserIds(req)) });
  if (!before) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  const user = await User.findByIdAndUpdate(req.params.id, { blocked: req.body.blocked }, { new: true });
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  await recordAudit(req, 'user.block', 'user', user._id, { blocked: before?.blocked }, { blocked: user.blocked });
  res.json({ user: publicUser(user) });
});

router.get('/bookings/live', adminOnly, attachScope, requirePermission('admin:read'), async (req, res) => {
  const scopeFilter = isGlobalView(req) ? {} : bookingScopeFilter(req);
  const bookings = await Booking.find({ ...scopeFilter, status: { $in: ['confirmed', 'checkedIn', 'hold'] } }).sort({ startTime: 1 }).populate('spotId', 'title address lat lng city').populate('driverId', 'name phone').populate('hostId', 'name');
  res.json({ bookings });
});

router.get('/disputes', adminOnly, attachScope, requirePermission('admin:read'), async (req, res) => {
  const globalView = isGlobalView(req);
  const bookingIds = globalView ? null : await Booking.find(bookingScopeFilter(req)).distinct('_id');
  const disputes = await Dispute.find(bookingIds ? { bookingId: { $in: bookingIds } } : {}).sort({ createdAt: -1 }).limit(100).populate('bookingId').populate('raisedBy', 'name');
  res.json({ disputes });
});

router.patch('/disputes/:id', adminOnly, attachScope, requireAnyPermission(['disputes:resolve', 'finance:refund']), async (req, res) => {
  const existing = await Dispute.findById(req.params.id);
  if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Dispute not found' } });
  if (!isGlobalView(req)) {
    const booking = await Booking.findById(existing.bookingId).populate('spotId', 'buildingId organizationId');
    if (!(await canAccessBooking(req, booking, booking && booking.spotId))) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } });
  }
  const schema = z.object({ status: z.enum(['resolved', 'rejected']), refundAmount: z.number().optional(), adminNote: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  if (existing.status !== 'open') return res.json({ dispute: existing });

  const refundPaise = parsed.data.status === 'resolved' && parsed.data.refundAmount > 0 ? toPaise(parsed.data.refundAmount, 'refund amount') : 0;
  try {
    const dispute = await withTransaction(async (session) => {
      const claimed = await Dispute.findOneAndUpdate(
        { _id: existing._id, status: 'open' },
        {
          $set: {
            status: parsed.data.status,
            adminNote: parsed.data.adminNote || existing.adminNote,
            resolvedAt: new Date(),
            refundAmount: fromPaise(refundPaise),
            refundAmountPaise: refundPaise,
          },
        },
        { new: true, session }
      );
      if (!claimed) return Dispute.findById(existing._id).session(session);

      if (refundPaise > 0) {
        const booking = await Booking.findById(claimed.bookingId).session(session);
        if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
        await Payment.create([{
          bookingId: booking._id,
          userId: booking.driverId,
          method: 'wallet',
          amount: fromPaise(refundPaise),
          amountPaise: refundPaise,
          status: 'refunded',
          meta: { reason: 'dispute refund', disputeId: claimed._id },
        }], { session });
        await User.updateOne(
          { _id: booking.driverId },
          { $inc: { walletBalancePaise: refundPaise, walletBalance: fromPaise(refundPaise) } },
          { session }
        );
        await recordRefund(booking, refundPaise, `dispute:${claimed._id}`, {}, session);
      }
      failAt('dispute:commit');
      return claimed;
    });
    await recordAudit(req, 'dispute.resolve', 'dispute', dispute._id, { status: existing.status }, { status: dispute.status, refundAmount: dispute.refundAmount });
    res.json({ dispute });
  } catch (error) {
    res.status(error.status || 500).json({ error: { code: error.code || 'ERROR', message: error.message } });
  }
});

router.get('/finance/risk', requirePermission('finance:read'), async (req, res, next) => {
  try {
    res.json(await riskSignals());
  } catch (error) {
    next(error);
  }
});

router.get('/finance/reconciliation', requirePermission('finance:read'), async (req, res, next) => {
  try {
    res.json(await reconcile());
  } catch (error) {
    next(error);
  }
});

router.get('/payouts', requirePermission('payouts:read'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const query = status ? { status } : {};
  const payouts = await Payout.find(query).sort({ createdAt: -1 }).limit(200).populate('hostId', 'name phone rating');
  res.json({ payouts });
});

router.patch('/payouts/:id/approve', requirePermission('payouts:manage'), async (req, res, next) => {
  const parsed = z.object({ providerRef: z.string().max(120).optional(), adminNote: z.string().max(500).optional() }).safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid payout approval' } });
  try {
    const outcome = await withTransaction(async (session) => {
      const existing = await Payout.findById(req.params.id).session(session);
      if (!existing) throw Object.assign(new Error('Payout not found'), { status: 404, code: 'NOT_FOUND' });
      if (existing.status !== 'requested') return { payout: existing, changed: false, before: existing.status };
      const providerDetails = await payoutProvider.initiate(existing);
      const payout = await Payout.findOneAndUpdate(
        { _id: existing._id, status: 'requested' },
        { $set: {
          status: 'approved',
          provider: providerDetails.provider,
          providerRef: parsed.data.providerRef || providerDetails.providerRef || `manual-${existing._id}`,
          adminNote: parsed.data.adminNote || existing.adminNote,
          processedBy: payoutActor(req),
          approvedAt: new Date(),
          processedAt: new Date(),
        } },
        { new: true, session }
      );
      return payout ? { payout, changed: true, before: existing.status } : { payout: await Payout.findById(existing._id).session(session), changed: false, before: existing.status };
    });
    if (outcome.changed) {
      await recordAudit(req, 'payout.approve', 'payout', outcome.payout._id, { status: outcome.before }, { status: 'approved' });
      await notify(outcome.payout.hostId, { type: 'payout', title: 'Payout approved', body: `₹${fromPaise(valuePaise(outcome.payout, 'amount'))} payout approved.` });
    }
    res.json({ payout: outcome.payout });
  } catch (error) {
    next(error);
  }
});

router.patch('/payouts/:id/paid', requirePermission('payouts:manage'), async (req, res, next) => {
  const parsed = z.object({ utr: z.string().min(4).max(64), providerRef: z.string().max(120).optional(), adminNote: z.string().max(500).optional() }).safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'UTR is required' } });
  try {
    const outcome = await withTransaction(async (session) => {
      const existing = await Payout.findById(req.params.id).session(session);
      if (!existing) throw Object.assign(new Error('Payout not found'), { status: 404, code: 'NOT_FOUND' });
      if (existing.status === 'paid') return { payout: existing, changed: false, before: existing.status };
      const payout = await Payout.findOneAndUpdate(
        { _id: existing._id, status: { $in: ['approved', 'processing'] } },
        { $set: {
          status: 'paid',
          utr: parsed.data.utr,
          providerRef: parsed.data.providerRef || existing.providerRef,
          adminNote: parsed.data.adminNote || existing.adminNote,
          processedBy: payoutActor(req),
          paidAt: new Date(),
          processedAt: new Date(),
        } },
        { new: true, session }
      );
      if (!payout) return { payout: await Payout.findById(existing._id).session(session), changed: false, before: existing.status };
      await recordPayoutSettlement(payout, session);
      return { payout, changed: true, before: existing.status };
    });
    if (outcome.changed) {
      await recordAudit(req, 'payout.paid', 'payout', outcome.payout._id, { status: outcome.before }, { status: 'paid', utr: outcome.payout.utr });
      await notify(outcome.payout.hostId, { type: 'payout', title: 'Payout sent', body: `₹${fromPaise(valuePaise(outcome.payout, 'amount'))} sent. UTR ${outcome.payout.utr}.` });
    }
    res.json({ payout: outcome.payout });
  } catch (error) {
    next(error);
  }
});

async function reversePayout(req, res, next, targetStatus) {
  const parsed = z.object({ reason: z.string().max(500).optional(), adminNote: z.string().max(500).optional() }).safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid payout reversal' } });
  try {
    const outcome = await withTransaction(async (session) => {
      const existing = await Payout.findById(req.params.id).session(session);
      if (!existing) throw Object.assign(new Error('Payout not found'), { status: 404, code: 'NOT_FOUND' });
      if (['paid', 'rejected', 'failed'].includes(existing.status)) return { payout: existing, changed: false, before: existing.status };
      const allowed = targetStatus === 'rejected' ? ['requested', 'approved'] : ['approved', 'processing'];
      const payout = await Payout.findOneAndUpdate(
        { _id: existing._id, status: { $in: allowed } },
        { $set: {
          status: targetStatus,
          failureReason: parsed.data.reason || parsed.data.adminNote || targetStatus,
          adminNote: parsed.data.adminNote || existing.adminNote,
          processedBy: payoutActor(req),
          [targetStatus === 'failed' ? 'failedAt' : 'rejectedAt']: new Date(),
          processedAt: new Date(),
        } },
        { new: true, session }
      );
      if (!payout) return { payout: await Payout.findById(existing._id).session(session), changed: false, before: existing.status };
      const amountPaise = valuePaise(payout, 'amount');
      await User.updateOne({ _id: payout.hostId }, { $inc: { walletBalancePaise: amountPaise, walletBalance: fromPaise(amountPaise) } }, { session });
      await recordPayoutReversal(payout, session);
      failAt('payout:reverse');
      return { payout, changed: true, before: existing.status };
    });
    if (outcome.changed) {
      await recordAudit(req, 'payout.reverse', 'payout', outcome.payout._id, { status: outcome.before }, { status: targetStatus, reason: outcome.payout.failureReason });
      await notify(outcome.payout.hostId, { type: 'payout', title: 'Payout reversed', body: `₹${fromPaise(valuePaise(outcome.payout, 'amount'))} returned to your wallet.` });
    }
    res.json({ payout: outcome.payout });
  } catch (error) {
    next(error);
  }
}

router.patch('/payouts/:id/reject', requirePermission('payouts:manage'), (req, res, next) => reversePayout(req, res, next, 'rejected'));
router.patch('/payouts/:id/fail', requirePermission('payouts:manage'), (req, res, next) => reversePayout(req, res, next, 'failed'));

router.get('/audit', adminOnly, attachScope, requirePermission('audit:read'), async (req, res) => {
  const { AuditEvent } = require('../models');
  const userIds = await scopedUserIds(req);
  const events = await AuditEvent.find(userIds ? { actorId: { $in: userIds } } : {}).sort({ createdAt: -1 }).limit(100).populate('actorId', 'name phone');
  res.json({ events });
});

module.exports = { router, adminOnly };
