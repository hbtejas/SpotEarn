const { Booking, Payment, Dispute, User } = require('../models');

async function riskSignals() {
  const since = new Date(Date.now() - 30 * 86400000);
  const stale = new Date(Date.now() - 24 * 3600000);

  const duplicateUtrs = await Payment.aggregate([
    { $match: { utr: { $nin: [null, ''] } } },
    { $group: { _id: '$utr', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 20 },
  ]);

  const frequentCancellations = await Booking.aggregate([
    { $match: { status: 'cancelled', cancelledAt: { $gte: since }, cancelledBy: 'driver' } },
    { $group: { _id: '$driverId', count: { $sum: 1 } } },
    { $match: { count: { $gte: 5 } } },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
    { $project: { count: 1, name: { $arrayElemAt: ['$user.name', 0] }, phone: { $arrayElemAt: ['$user.phone', 0] } } },
    { $limit: 20 },
  ]);

  const refundHeavy = await Payment.aggregate([
    { $match: { status: 'refunded', createdAt: { $gte: since } } },
    { $group: { _id: '$userId', count: { $sum: 1 }, amountPaise: { $sum: '$amountPaise' } } },
    { $match: { $or: [{ count: { $gte: 3 } }, { amountPaise: { $gte: 50000 } }] } },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
    { $project: { count: 1, amountPaise: 1, name: { $arrayElemAt: ['$user.name', 0] }, phone: { $arrayElemAt: ['$user.phone', 0] } } },
    { $limit: 20 },
  ]);

  const [lockedAccounts, failedAttempts, staleDisputes] = await Promise.all([
    User.countDocuments({ lockedUntil: { $gt: new Date() } }),
    User.countDocuments({ failedPasswordAttempts: { $gte: 3 } }),
    Dispute.countDocuments({ status: 'open', createdAt: { $lt: stale } }),
  ]);

  const checks = {
    duplicateUtrs: duplicateUtrs.length,
    frequentCancellations: frequentCancellations.length,
    refundHeavyUsers: refundHeavy.length,
    lockedAccounts,
    failedAttempts,
    staleDisputes,
  };
  return {
    generatedAt: new Date().toISOString(),
    checks,
    duplicateUtrs,
    frequentCancellations,
    refundHeavyUsers: refundHeavy,
  };
}

module.exports = { riskSignals };
