const { Booking, Spot, Payment, User, SpotLock, Notification, Review } = require('../models');
const { moneyBreakdown, calcRefund, overstayFee, RUPEE, randomDigits, tokenFor, haversine, timeStr } = require('../utils');
const { emitBooking, emitSpot, emitToUser, notify } = require('../realtime');
const config = require('../config');
const crypto = require('crypto');
const { getRedis, withRedisLock } = require('../redis');
const { recordConfirmation, recordRelease, recordRefund } = require('./ledger.service');

const inProgress = new Map(); // bookingId -> Promise

function activeStatuses() {
  return ['hold', 'confirmed', 'checkedIn'];
}

async function overlapCount(spotId, start, end, excludeId = null) {
  const q = { spotId, status: { $in: activeStatuses() }, startTime: { $lt: end }, endTime: { $gt: start } };
  if (excludeId) q._id = { $ne: excludeId };
  return Booking.countDocuments(q);
}

async function withSpotLock(spotId, fn) {
  if (getRedis()) {
    try {
      const result = await withRedisLock(`spotearn:lock:spot:${spotId}`, 5000, fn);
      if (result.acquired) return result.value;
    } catch (err) {
      console.error('[booking] redis lock fallback:', err.message);
    }
  }
  const lockId = `lock:${spotId}`;
  const owner = tokenFor();
  for (let attempt = 0; attempt < 5; attempt++) {
    const inserted = await SpotLock.findOneAndUpdate(
      { _id: lockId, $or: [{ expiresAt: { $lt: new Date() } }, { owner }] },
      { $set: { owner, expiresAt: new Date(Date.now() + 5000) } },
      { upsert: true, new: true }
    );
    if (inserted.owner === owner) {
      try {
        return await fn();
      } finally {
        await SpotLock.findByIdAndDelete(lockId);
      }
    }
    await new Promise((r) => setTimeout(r, 60));
  }
  throw Object.assign(new Error('Spot is busy, please retry'), { status: 409, code: 'SPOT_BUSY' });
}

function validateInterval(start, end, spot) {
  const startDt = new Date(start);
  const endDt = new Date(end);
  if (isNaN(startDt) || isNaN(endDt) || startDt >= endDt) throw Object.assign(new Error('Invalid time range'), { status: 400, code: 'BAD_TIME' });
  if (endDt.getTime() <= Date.now()) throw Object.assign(new Error('Start time must be in the future'), { status: 400, code: 'PAST_TIME' });
  const mins = (endDt - startDt) / 60000;
  if (mins < 60) throw Object.assign(new Error('Minimum booking is 1 hour'), { status: 400, code: 'TOO_SHORT' });
  if (mins > 31 * 24 * 60) throw Object.assign(new Error('Maximum booking is 31 days'), { status: 400, code: 'TOO_LONG' });
  if (spot.autoSchedule?.days?.length) {
    const { start: winStart, end: winEnd, days } = spot.autoSchedule;
    const overnight = winStart > winEnd;
    let day = startDt.getDay();
    const hhmm = `${String(startDt.getHours()).padStart(2, '0')}:${String(startDt.getMinutes()).padStart(2, '0')}`;
    if (overnight && hhmm < winEnd) day = (day + 6) % 7;
    const inWindow = overnight ? hhmm >= winStart || hhmm < winEnd : hhmm >= winStart && hhmm < winEnd;
    if (!days.includes(day) || !inWindow) {
      throw Object.assign(new Error('Outside listing schedule'), { status: 400, code: 'OUT_OF_SCHEDULE' });
    }
  }
}

async function createHold(userId, { spotId, startTime, endTime, type, vehicleNumber, autoRenew }) {
  const spot = await Spot.findById(spotId);
  if (!spot || spot.status !== 'approved' || !spot.isListed) throw Object.assign(new Error('Spot unavailable'), { status: 404, code: 'SPOT_UNAVAILABLE' });
  validateInterval(startTime, endTime, spot);
  const existing = await Booking.findOne({ spotId, driverId: userId, status: 'hold', holdExpiresAt: { $gt: new Date() } });
  if (existing) {
    existing.startTime = startTime;
    existing.endTime = endTime;
    existing.type = type;
    existing.autoRenew = type === 'monthly' ? !!autoRenew : false;
    existing.holdExpiresAt = new Date(Date.now() + config.holdMinutes * 60 * 1000);
    existing.vehicleNumber = vehicleNumber || existing.vehicleNumber;
    await existing.save();
    return existing.populateDetails?.() || existing;
  }
  return withSpotLock(spotId, async () => {
    const count = await overlapCount(spotId, startTime, endTime);
    if (count >= spot.capacity) throw Object.assign(new Error('Just got booked'), { status: 409, code: 'JUST_BOOKED' });
    if (type === 'monthly' && !spot.pricePerMonth) throw Object.assign(new Error('Monthly pass is not available for this spot'), { status: 400, code: 'PRICE_UNAVAILABLE' });
    if (type === 'fullDay' && !spot.pricePerDay) throw Object.assign(new Error('Full-day price is not available'), { status: 400, code: 'PRICE_UNAVAILABLE' });
    const price = type === 'monthly' ? spot.pricePerMonth : type === 'fullDay' ? spot.pricePerDay : Math.max(spot.pricePerHour, Math.ceil((new Date(endTime) - new Date(startTime)) / 3600000) * spot.pricePerHour);
    const money = moneyBreakdown(price);
    const booking = await Booking.create({
      spotId, driverId: userId, hostId: spot.hostId,
      startTime, endTime, type,
      autoRenew: type === 'monthly' ? !!autoRenew : false,
      ...money,
      holdExpiresAt: new Date(Date.now() + config.holdMinutes * 60 * 1000),
      vehicleNumber,
    });
    return booking;
  });
}

async function confirmBooking(userId, bookingId, { method = 'wallet', simulate, razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
  if (String(booking.driverId) !== String(userId)) throw Object.assign(new Error('Not your booking'), { status: 403, code: 'FORBIDDEN' });
  if (booking.status !== 'hold' || booking.holdExpiresAt < new Date()) throw Object.assign(new Error('Hold expired'), { status: 400, code: 'HOLD_EXPIRED' });

  const paymentExists = await Payment.findOne({ bookingId, status: { $in: ['escrow', 'released'] } });
  if (paymentExists) return { booking, payment: paymentExists };

  if (simulate === 'failure') throw Object.assign(new Error('Payment failed (simulated)'), { status: 402, code: 'PAYMENT_FAILED' });

  const useRazorpay = config.razorpay.keyId && config.razorpay.keySecret;
  if (method === 'razorpay' && useRazorpay) {
    if (!razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
      throw Object.assign(new Error('Missing Razorpay payload'), { status: 400, code: 'BAD_REQUEST' });
    }
    const expected = crypto.createHmac('sha256', config.razorpay.keySecret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
    if (expected !== razorpaySignature) throw Object.assign(new Error('Invalid payment signature'), { status: 400, code: 'BAD_SIGNATURE' });
  }

  if (method === 'wallet') {
    const driver = await User.findById(userId);
    if (driver.walletBalance < booking.totalAmount) throw Object.assign(new Error('Insufficient wallet balance'), { status: 402, code: 'INSUFFICIENT_FUNDS' });
    await User.findByIdAndUpdate(userId, { $inc: { walletBalance: -booking.totalAmount } });
  }

  const payment = await Payment.create({
    bookingId: booking._id,
    userId,
    method,
    amount: booking.totalAmount,
    status: 'escrow',
    providerOrderId: razorpayOrderId || null,
    providerPaymentId: razorpayPaymentId || null,
    meta: simulate ? { simulate } : {},
  });

  booking.status = 'confirmed';
  booking.qrToken = booking.qrToken || tokenFor();
  booking.gateOtp = booking.gateOtp || randomDigits(4);
  booking.paymentId = payment._id;
  await booking.save();
  await recordConfirmation(booking, payment._id);

  await Notification.create({
    userId: booking.hostId,
    type: 'booking_confirmed',
    title: 'Spot booked!',
    body: `${await userName(userId)} booked ${timeStr(booking.startTime)}-${timeStr(booking.endTime)} for ₹${booking.totalAmount}`,
    data: { bookingId: booking._id },
  });

  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  const spot = await Spot.findById(booking.spotId);
  if (spot && spot.capacity <= 1 && spot.isListed) {
    spot.isListed = false;
    spot.autoHidden = true;
    await spot.save();
    emitSpot(spot, 'spot_unlisted');
  }
  emitBooking(populated, 'spot_booked');
  emitToUser(booking.hostId, 'notification', { type: 'booking_confirmed', title: 'Spot booked!', body: `Your spot was booked for ₹${booking.totalAmount}` });
  return { booking: populated, payment };
}

async function checkin(bookingId, { otp, photo }) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
  if (booking.status !== 'confirmed') throw Object.assign(new Error('Cannot check in'), { status: 400, code: 'BAD_STATE' });
  if (otp && otp !== booking.gateOtp) throw Object.assign(new Error('Invalid gate OTP'), { status: 400, code: 'BAD_OTP' });
  booking.status = 'checkedIn';
  booking.checkedInAt = new Date();
  if (photo) booking.checkInPhoto = photo;
  await booking.save();
  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_status');
  notify(booking.hostId, { type: 'checked_in', title: 'Driver checked in', body: `${await userName(booking.driverId)} is now parked.` });
  return populated;
}

async function checkout(bookingId, { photo } = {}) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
  if (!['confirmed', 'checkedIn'].includes(booking.status)) throw Object.assign(new Error('Cannot checkout'), { status: 400, code: 'BAD_STATE' });
  const now = Date.now();
  const fee = overstayFee(booking.endTime, now);
  const previousOverstay = booking.overstayAmount || 0;
  const overstayIncrement = Math.max(0, fee - previousOverstay);
  booking.overstayAmount = previousOverstay + overstayIncrement;
  booking.status = 'checkedOut';
  booking.checkedOutAt = new Date();
  if (photo) booking.checkOutPhoto = photo;

  let earlyRefund = 0;
  let hostPayout = booking.hostEarning;
  const confirmedHostEarning = booking.hostEarning;
  const spotDoc = await Spot.findById(booking.spotId);
  if (booking.hostEarlyReturnAt && now < new Date(booking.endTime).getTime() && spotDoc) {
    const unusedHours = Math.max(1, Math.ceil((new Date(booking.endTime).getTime() - now) / 3600000));
    const unusedBase = Math.min(booking.baseAmount, unusedHours * spotDoc.pricePerHour);
    const ratio = booking.baseAmount > 0 ? unusedBase / booking.baseAmount : 0;
    earlyRefund = RUPEE(booking.totalAmount * ratio);
    hostPayout = RUPEE(Math.max(0, booking.hostEarning - unusedBase));
    booking.hostEarning = hostPayout;
    booking.refundAmount = RUPEE((booking.refundAmount || 0) + earlyRefund);
  }

  const released = await Payment.findOneAndUpdate(
    { bookingId: booking._id, status: 'escrow' },
    { $set: { status: 'released', refundedAmount: earlyRefund } },
    { new: true }
  );
  if (released) {
    await User.findByIdAndUpdate(booking.hostId, { $inc: { walletBalance: hostPayout } });
    await recordRelease(booking);
    await Notification.create({
      userId: booking.hostId,
      type: 'earning',
      title: 'You earned',
      body: `₹${hostPayout} released to your wallet after checkout.`,
      data: { bookingId: booking._id },
    });
  }
  if (earlyRefund > 0) {
    await Payment.create({ bookingId: booking._id, userId: booking.driverId, method: 'wallet', amount: earlyRefund, status: 'refunded', meta: { reason: 'host early return' } });
    await User.findByIdAndUpdate(booking.driverId, { $inc: { walletBalance: earlyRefund } });
    await recordRefund(booking, earlyRefund, 'host_early_return', { hostEarning: RUPEE(Math.max(0, confirmedHostEarning - hostPayout)) });
    notify(booking.driverId, { type: 'refund', title: 'Partial refund', body: `₹${earlyRefund} refunded for the host's early return.` });
  }
  if (overstayIncrement > 0) {
    const driver = await User.findByIdAndUpdate(booking.driverId, { $inc: { walletBalance: -overstayIncrement } }, { new: true });
    if (driver.walletBalance < 0) {
      booking.overstayUnpaid = RUPEE((booking.overstayUnpaid || 0) - driver.walletBalance);
      await User.findByIdAndUpdate(booking.driverId, { $set: { walletBalance: 0 } });
    }
    notify(booking.driverId, { type: 'overstay', title: 'Overstay charge', body: `₹${overstayIncrement} charged for extra time.` });
    notify(booking.hostId, { type: 'overstay', title: 'Overstay alert', body: `Driver stayed ${Math.ceil((now - new Date(booking.endTime).getTime()) / 60000)} extra minutes.` });
  }
  booking.reviewRequested = true;
  await booking.save();
  const spot = await Spot.findById(booking.spotId);
  if (spot?.autoHidden) {
    spot.isListed = true;
    spot.autoHidden = false;
    await spot.save();
    emitSpot(spot, 'spot_listed');
  }
  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_status');
  emitToUser(booking.hostId, 'wallet_updated', { walletBalance: (await User.findById(booking.hostId)).walletBalance });
  return populated;
}

async function cancelBooking(bookingId, userId, role) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
  const isDriver = String(userId) === String(booking.driverId);
  const isHost = String(userId) === String(booking.hostId);
  if (!isDriver && !isHost && role !== 'admin') throw Object.assign(new Error('Not allowed'), { status: 403, code: 'FORBIDDEN' });
  if (!['hold', 'confirmed'].includes(booking.status)) throw Object.assign(new Error('Cannot cancel'), { status: 400, code: 'BAD_STATE' });
  const cancelledBy = role === 'admin' ? 'system' : isDriver ? 'driver' : 'host';
  const isHostCancel = cancelledBy === 'host';
  booking.status = 'cancelled';
  booking.cancelledAt = new Date();
  booking.cancelReason = 'cancelled';
  booking.cancelledBy;
  booking.cancelledBy = cancelledBy;
  const escrowPayment = await Payment.findOne({ bookingId: booking._id, status: 'escrow' });
  const refund = escrowPayment ? calcRefund(booking) : 0;
  booking.refundAmount = refund;
  await booking.save();

  await Payment.findOneAndUpdate({ bookingId: booking._id, status: 'escrow' }, { $set: { status: 'refunded', refundedAmount: refund } });
  if (refund > 0) {
    await Payment.create({ bookingId: booking._id, userId: booking.driverId, method: 'wallet', amount: refund, status: 'refunded', meta: { reason: 'cancellation refund' } });
    await User.findByIdAndUpdate(booking.driverId, { $inc: { walletBalance: refund } });
    await recordRefund(booking, refund, 'cancellation');
  }
  if (isHostCancel) {
    const host = await User.findById(booking.hostId);
    await User.findByIdAndUpdate(booking.hostId, { $set: { rating: Math.max(1, host.rating - 0.1) } });
  }
  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city isListed').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_cancelled');
  const spot = await Spot.findById(booking.spotId);
  if (spot?.autoHidden) {
    spot.isListed = true;
    spot.autoHidden = false;
    await spot.save();
    emitSpot(spot, 'spot_listed');
  } else if (spot?.isListed) {
    emitSpot(spot, 'spot_listed');
  }
  notify(booking.driverId, { type: 'cancelled', title: 'Booking cancelled', body: `Refund of ₹${refund} credited.` });
  notify(booking.hostId, { type: 'cancelled', title: 'Booking cancelled', body: cancelledBy === 'host' ? 'You cancelled this booking.' : 'Driver cancelled this booking.' });
  return populated;
}

async function extendBooking(bookingId, userId, minutes) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
  if (String(booking.driverId) !== String(userId)) throw Object.assign(new Error('Not your booking'), { status: 403, code: 'FORBIDDEN' });
  if (!['confirmed', 'checkedIn'].includes(booking.status)) throw Object.assign(new Error('Cannot extend'), { status: 400, code: 'BAD_STATE' });
  const newEnd = new Date(booking.endTime.getTime() + minutes * 60 * 1000);
  const count = await overlapCount(booking.spotId, booking.startTime, newEnd, booking._id);
  const spot = await Spot.findById(booking.spotId);
  if (count >= spot.capacity) throw Object.assign(new Error('No availability for extension'), { status: 409, code: 'JUST_BOOKED' });
  const hourlyRate = spot.pricePerHour;
  const extra = moneyBreakdown((minutes / 60) * hourlyRate);
  const driver = await User.findById(userId);
  if (driver.walletBalance < extra.totalAmount) throw Object.assign(new Error('Insufficient wallet for extension'), { status: 402, code: 'INSUFFICIENT_FUNDS' });
  await User.findByIdAndUpdate(userId, { $inc: { walletBalance: -extra.totalAmount } });
  await Payment.create({ bookingId: booking._id, userId, method: 'wallet', amount: extra.totalAmount, status: 'released', meta: { reason: 'extension' } });
  booking.endTime = newEnd;
  booking.hostEarning = RUPEE(booking.hostEarning + extra.baseAmount);
  booking.totalAmount = RUPEE(booking.totalAmount + extra.totalAmount);
  await User.findByIdAndUpdate(booking.hostId, { $inc: { walletBalance: extra.baseAmount } });
  await booking.save();
  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_extended');
  notify(booking.hostId, { type: 'extended', title: 'Booking extended', body: `Extended by ${minutes} min. Extra ₹${extra.totalAmount} collected.` });
  return populated;
}

async function hostEarlyReturn(bookingId, hostId) {
  const booking = await Booking.findById(bookingId);
  if (!booking || String(booking.hostId) !== String(hostId)) throw Object.assign(new Error('Not allowed'), { status: 403, code: 'FORBIDDEN' });
  if (!['confirmed', 'checkedIn'].includes(booking.status)) throw Object.assign(new Error('Bad state'), { status: 400, code: 'BAD_STATE' });
  booking.hostEarlyReturnAt = new Date();
  await booking.save();
  notify(booking.driverId, { type: 'early_return', title: 'Host returning early', body: 'Please vacate within 30 minutes for a partial refund.' });
  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_status');
  return populated;
}

async function addReview(bookingId, fromId, { rating, comment }) {
  const booking = await Booking.findById(bookingId);
  if (!booking || booking.status !== 'checkedOut') throw Object.assign(new Error('Review not allowed'), { status: 400, code: 'BAD_STATE' });
  const toId = String(fromId) === String(booking.driverId) ? booking.hostId : booking.driverId;
  const review = await Review.findOneAndUpdate({ bookingId, fromId }, { $set: { rating, comment, toId } }, { new: true, upsert: true });
  const agg = await Review.aggregate([{ $match: { toId } }, { $group: { _id: '$toId', avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  if (agg.length) await User.findByIdAndUpdate(toId, { rating: RUPEE(agg[0].avg), reviewCount: agg[0].count });
  return review;
}

async function userName(id) {
  const u = await User.findById(id).select('name');
  return u?.name || 'Someone';
}

module.exports = {
  activeStatuses, overlapCount, withSpotLock, createHold, confirmBooking, checkin, checkout,
  cancelBooking, extendBooking, hostEarlyReturn, addReview, userName,
};
