const { Payment, Booking, LedgerEntry, User } = require('../models');

async function reconcile({ pendingMinutes = 30 } = {}) {
  const pendingCutoff = new Date(Date.now() - pendingMinutes * 60000);
  const pendingPayments = await Payment.find({
    lifecycleStatus: { $in: ['CREATED', 'PENDING', 'OBSERVED', 'VERIFYING'] },
    createdAt: { $lt: pendingCutoff },
  }).sort({ createdAt: 1 }).limit(100).lean();

  const observedPayments = await Payment.find({ lifecycleStatus: 'OBSERVED' }).sort({ createdAt: 1 }).limit(100).lean();

  const duplicateUtrs = await Payment.aggregate([
    { $match: { utr: { $nin: [null, ''] } } },
    { $group: { _id: '$utr', count: { $sum: 1 }, paymentIds: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 50 },
  ]);

  const duplicateEscrows = await Payment.aggregate([
    { $match: { status: 'escrow', bookingId: { $ne: null } } },
    { $group: { _id: '$bookingId', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 50 },
  ]);

  const ledgerMismatches = await LedgerEntry.aggregate([
    { $group: {
      _id: '$transactionId',
      debitPaise: { $sum: { $ifNull: ['$debitPaise', 0] } },
      creditPaise: { $sum: { $ifNull: ['$creditPaise', 0] } },
    } },
    { $match: { $expr: { $ne: ['$debitPaise', '$creditPaise'] } } },
    { $limit: 50 },
  ]);

  const bookingMismatches = await Booking.aggregate([
    { $match: { totalAmountPaise: { $type: 'number' } } },
    { $match: { $expr: { $ne: [
      { $add: [
        { $ifNull: ['$baseAmountPaise', 0] },
        { $ifNull: ['$commissionPaise', 0] },
        { $ifNull: ['$gstPaise', 0] },
      ] },
      '$totalAmountPaise',
    ] } } },
    { $limit: 50 },
  ]);

  const negativeWallets = await User.find({ walletBalancePaise: { $lt: 0 } }).select('name phone walletBalancePaise').limit(50).lean();

  const checks = {
    pendingPayments: pendingPayments.length,
    observedPayments: observedPayments.length,
    duplicateUtrs: duplicateUtrs.length,
    duplicateEscrows: duplicateEscrows.length,
    ledgerMismatches: ledgerMismatches.length,
    bookingMismatches: bookingMismatches.length,
    negativeWallets: negativeWallets.length,
  };

  return {
    ok: Object.values(checks).every((value) => value === 0),
    generatedAt: new Date().toISOString(),
    checks,
    pendingPayments,
    observedPayments,
    duplicateUtrs,
    duplicateEscrows,
    ledgerMismatches,
    bookingMismatches,
    negativeWallets,
  };
}

module.exports = { reconcile };
