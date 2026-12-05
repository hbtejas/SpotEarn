const { Booking, Spot, Payment, User, SpotLock, Notification, Review } = require('../models');
const { randomDigits, tokenFor, haversine, timeStr, RUPEE } = require('../utils');
const { calcRefundPaise, fromPaise, moneyBreakdownPaise, overstayFeePaise, toPaise, valuePaise } = require('../money');
const { emitBooking, emitSpot, emitToUser, notify } = require('../realtime');
const config = require('../config');
const { getRedis, withRedisLock } = require('../redis');
const { recordConfirmation, recordRelease, recordRefund, recordExtension, recordOverstay } = require('./ledger.service');
const { withTransaction } = require('./transaction');
const { failAt } = require('../testing/faults');

const inProgress = new Map();

function activeStatuses() {
  return ['hold', 'confirmed', 'checkedIn'];
}

function walletDelta(paise) {
  return {
    walletBalancePaise: paise,
    walletBalance: (paise < 0 ? -1 : 1) * fromPaise(Math.abs(paise)),
  };
}

async function overlapCount(spotId, start, end, excludeId = null, session = null) {
  const q = { spotId, status: { $in: activeStatuses() }, startTime: { $lt: end }, endTime: { $gt: start } };
  if (excludeId) q._id = { $ne: excludeId };
  const query = Booking.countDocuments(q);
  if (session) query.session(session);
  return query;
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

function quoteFor(spot, type, startTime, endTime) {
  const hourly = valuePaise(spot, 'pricePerHour');
  let basePaise;
  if (type === 'monthly') {
    const monthly = valuePaise(spot, 'pricePerMonth');
    if (monthly <= 0) throw Object.assign(new Error('Monthly pass is not available for this spot'), { status: 400, code: 'PRICE_UNAVAILABLE' });
    basePaise = monthly;
  } else if (type === 'fullDay') {
    const daily = valuePaise(spot, 'pricePerDay');
    if (daily <= 0) throw Object.assign(new Error('Full-day price is not available'), { status: 400, code: 'PRICE_UNAVAILABLE' });
    basePaise = daily;
  } else {
    const hours = Math.max(1, Math.ceil((new Date(endTime) - new Date(startTime)) / 3600000));
    basePaise = Math.max(hourly, hours * hourly);
  }
  return moneyBreakdownPaise(basePaise);
}

async function createHold(userId, { spotId, startTime, endTime, type, vehicleNumber, autoRenew }) {
  const spot = await Spot.findById(spotId);
  if (!spot || spot.status !== 'approved' || !spot.isListed) throw Object.assign(new Error('Spot unavailable'), { status: 404, code: 'SPOT_UNAVAILABLE' });
  validateInterval(startTime, endTime, spot);
  const money = quoteFor(spot, type, startTime, endTime);
  const existing = await Booking.findOne({ spotId, driverId: userId, status: 'hold', holdExpiresAt: { $gt: new Date() } });
  if (existing) {
    existing.startTime = startTime;
    existing.endTime = endTime;
    existing.type = type;
    existing.autoRenew = type === 'monthly' ? !!autoRenew : false;
    existing.holdExpiresAt = new Date(Date.now() + config.holdMinutes * 60 * 1000);
    existing.vehicleNumber = vehicleNumber || existing.vehicleNumber;
    existing.buildingId = spot.buildingId;
    existing.organizationId = spot.organizationId;
    Object.assign(existing, money);
    await existing.save();
    return existing;
  }
  return withSpotLock(spotId, async () => {
    const count = await overlapCount(spotId, startTime, endTime);
    if (count >= spot.capacity) throw Object.assign(new Error('Just got booked'), { status: 409, code: 'JUST_BOOKED' });
    return Booking.create({
      spotId, driverId: userId, hostId: spot.hostId,
      buildingId: spot.buildingId, organizationId: spot.organizationId,
      startTime, endTime, type,
      autoRenew: type === 'monthly' ? !!autoRenew : false,
      ...money,
      holdExpiresAt: new Date(Date.now() + config.holdMinutes * 60 * 1000),
      vehicleNumber,
    });
  });
}

async function confirmBooking(userId, bookingId, { method = 'wallet', simulate } = {}) {
  const outcome = await withTransaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
    if (String(booking.driverId) !== String(userId)) throw Object.assign(new Error('Not your booking'), { status: 403, code: 'FORBIDDEN' });

    const existing = await Payment.findOne({ bookingId, status: { $in: ['escrow', 'released'] } }).sort({ createdAt: -1 }).session(session);
    if (existing) return { booking, payment: existing, duplicate: true };

    if (booking.status !== 'hold' || booking.holdExpiresAt < new Date()) throw Object.assign(new Error('Hold expired'), { status: 400, code: 'HOLD_EXPIRED' });
    if (simulate === 'failure') throw Object.assign(new Error('Payment failed (simulated)'), { status: 402, code: 'PAYMENT_FAILED' });

    const totalPaise = valuePaise(booking, 'totalAmount');
    const qrToken = booking.qrToken || tokenFor();
    const gateOtp = booking.gateOtp || randomDigits(4);
    const claimed = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'hold', holdExpiresAt: { $gt: new Date() } },
      { $set: { status: 'confirmed', qrToken, gateOtp } },
      { new: true, session }
    );
    if (!claimed) throw Object.assign(new Error('Hold expired'), { status: 400, code: 'HOLD_EXPIRED' });

    if (method === 'wallet') {
      const driver = await User.findOneAndUpdate(
        { _id: userId, walletBalancePaise: { $gte: totalPaise } },
        { $inc: walletDelta(-totalPaise) },
        { new: true, session }
      );
      if (!driver) throw Object.assign(new Error('Insufficient wallet balance'), { status: 402, code: 'INSUFFICIENT_FUNDS' });
    }
    failAt('confirm:wallet');

    const [payment] = await Payment.create([{
      bookingId: claimed._id,
      userId,
      method,
      amount: fromPaise(totalPaise),
      amountPaise: totalPaise,
      expectedAmountPaise: totalPaise,
      status: 'escrow',
      meta: simulate ? { simulate } : {},
    }], { session });
    failAt('confirm:payment');

    claimed.paymentId = payment._id;
    await claimed.save({ session });
    await recordConfirmation(claimed, payment._id, session);
    failAt('confirm:ledger');
    return { booking: claimed, payment, duplicate: false };
  });

  if (outcome.duplicate) return { booking: outcome.booking, payment: outcome.payment };

  const populated = await Booking.findById(outcome.booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  const spot = await Spot.findById(outcome.booking.spotId);
  await notify(outcome.booking.hostId, {
    type: 'booking_confirmed',
    title: 'Spot booked!',
    body: `${await userName(userId)} booked ${timeStr(outcome.booking.startTime)}-${timeStr(outcome.booking.endTime)} for ₹${fromPaise(valuePaise(outcome.booking, 'totalAmount'))}`,
    data: { bookingId: outcome.booking._id },
  });
  if (spot && spot.capacity <= 1 && spot.isListed) {
    spot.isListed = false;
    spot.autoHidden = true;
    await spot.save();
    emitSpot(spot, 'spot_unlisted');
  }
  emitBooking(populated, 'spot_booked');
  return { booking: populated, payment: outcome.payment };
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
  const outcome = await withTransaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
    if (!['confirmed', 'checkedIn'].includes(booking.status)) throw Object.assign(new Error('Cannot checkout'), { status: 400, code: 'BAD_STATE' });

    const now = Date.now();
    const claimed = await Booking.findOneAndUpdate(
      { _id: booking._id, status: booking.status },
      { $set: { status: 'checkedOut', checkedOutAt: new Date(now), ...(photo ? { checkOutPhoto: photo } : {}) } },
      { new: true, session }
    );
    if (!claimed) throw Object.assign(new Error('Cannot checkout'), { status: 400, code: 'BAD_STATE' });

    const previousOverstay = valuePaise(claimed, 'overstayAmount');
    const feePaise = overstayFeePaise(claimed.endTime, now);
    const overstayIncrement = Math.max(0, feePaise - previousOverstay);
    claimed.overstayAmountPaise = feePaise;
    claimed.overstayAmount = fromPaise(feePaise);

    const escrow = await Payment.findOneAndUpdate(
      { bookingId: claimed._id, status: 'escrow' },
      { $set: { status: 'released' } },
      { new: true, session }
    );

    let earlyRefundPaise = 0;
    let hostPayoutPaise = valuePaise(claimed, 'hostEarning');
    const confirmedHostEarningPaise = hostPayoutPaise;
    if (escrow) {
      const spotDoc = await Spot.findById(claimed.spotId).session(session);
      if (claimed.hostEarlyReturnAt && now < new Date(claimed.endTime).getTime() && spotDoc) {
        const unusedHours = Math.max(1, Math.ceil((new Date(claimed.endTime).getTime() - now) / 3600000));
        const unusedBasePaise = Math.min(valuePaise(claimed, 'baseAmount'), unusedHours * valuePaise(spotDoc, 'pricePerHour'));
        const basePaise = valuePaise(claimed, 'baseAmount');
        const totalPaise = valuePaise(claimed, 'totalAmount');
        earlyRefundPaise = basePaise > 0 ? Math.round((totalPaise * unusedBasePaise) / basePaise) : 0;
        hostPayoutPaise = Math.max(0, hostPayoutPaise - unusedBasePaise);
        claimed.hostEarningPaise = hostPayoutPaise;
        claimed.hostEarning = fromPaise(hostPayoutPaise);
        claimed.refundAmountPaise = valuePaise(claimed, 'refundAmount') + earlyRefundPaise;
        claimed.refundAmount = fromPaise(claimed.refundAmountPaise);
      }

      if (hostPayoutPaise > 0) {
        await User.updateOne({ _id: claimed.hostId }, { $inc: walletDelta(hostPayoutPaise) }, { session });
        await recordRelease(claimed, session);
      }
      if (earlyRefundPaise > 0) {
        escrow.refundedAmount = fromPaise(earlyRefundPaise);
        escrow.refundedAmountPaise = earlyRefundPaise;
        await escrow.save({ session });
        await Payment.create([{
          bookingId: claimed._id,
          userId: claimed.driverId,
          method: 'wallet',
          amount: fromPaise(earlyRefundPaise),
          amountPaise: earlyRefundPaise,
          status: 'refunded',
          meta: { reason: 'host early return' },
        }], { session });
        await User.updateOne({ _id: claimed.driverId }, { $inc: walletDelta(earlyRefundPaise) }, { session });
        await recordRefund(claimed, earlyRefundPaise, 'host_early_return', {
          hostEarningPaise: Math.max(0, confirmedHostEarningPaise - hostPayoutPaise),
        }, session);
      }
    }

    if (overstayIncrement > 0) {
      const driver = await User.findById(claimed.driverId).session(session);
      const balance = valuePaise(driver, 'walletBalance');
      const charged = Math.min(balance, overstayIncrement);
      const unpaid = overstayIncrement - charged;
      if (charged > 0) {
        await User.updateOne({ _id: claimed.driverId }, { $inc: walletDelta(-charged) }, { session });
        await recordOverstay(claimed._id, charged, feePaise, session);
      }
      const previousUnpaid = valuePaise(claimed, 'overstayUnpaid');
      claimed.overstayUnpaidPaise = previousUnpaid + unpaid;
      claimed.overstayUnpaid = fromPaise(claimed.overstayUnpaidPaise);
    }

    failAt('checkout:commit');
    claimed.reviewRequested = true;
    await claimed.save({ session });
    return { booking: claimed, hostPayoutPaise, earlyRefundPaise, overstayIncrement };
  });

  const booking = outcome.booking;
  const spot = await Spot.findById(booking.spotId);
  if (spot?.autoHidden) {
    spot.isListed = true;
    spot.autoHidden = false;
    await spot.save();
    emitSpot(spot, 'spot_listed');
  }
  const populated = await Booking.findById(booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_status');
  emitToUser(booking.hostId, 'wallet_updated', { walletBalance: fromPaise(valuePaise(await User.findById(booking.hostId), 'walletBalance')) });
  if (outcome.hostPayoutPaise > 0) {
    await notify(booking.hostId, {
      type: 'earning',
      title: 'You earned',
      body: `₹${fromPaise(outcome.hostPayoutPaise)} released to your wallet after checkout.`,
      data: { bookingId: booking._id },
    });
  }
  if (outcome.earlyRefundPaise > 0) {
    notify(booking.driverId, { type: 'refund', title: 'Partial refund', body: `₹${fromPaise(outcome.earlyRefundPaise)} refunded for the host's early return.` });
  }
  if (outcome.overstayIncrement > 0) {
    notify(booking.driverId, { type: 'overstay', title: 'Overstay charge', body: `₹${fromPaise(outcome.overstayIncrement)} charged for extra time.` });
    notify(booking.hostId, { type: 'overstay', title: 'Overstay alert', body: `Driver stayed ${Math.ceil((Date.now() - new Date(booking.endTime).getTime()) / 60000)} extra minutes.` });
  }
  return populated;
}

async function cancelBooking(bookingId, userId, role) {
  const outcome = await withTransaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
    const isDriver = String(userId) === String(booking.driverId);
    const isHost = String(userId) === String(booking.hostId);
    if (!isDriver && !isHost && role !== 'admin') throw Object.assign(new Error('Not allowed'), { status: 403, code: 'FORBIDDEN' });
    if (!['hold', 'confirmed'].includes(booking.status)) throw Object.assign(new Error('Cannot cancel'), { status: 400, code: 'BAD_STATE' });
    const cancelledBy = role === 'admin' ? 'system' : isDriver ? 'driver' : 'host';

    const claimed = await Booking.findOneAndUpdate(
      { _id: booking._id, status: booking.status },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: 'cancelled', cancelledBy } },
      { new: true, session }
    );
    if (!claimed) throw Object.assign(new Error('Cannot cancel'), { status: 400, code: 'BAD_STATE' });

    const escrow = await Payment.findOne({ bookingId: claimed._id, status: 'escrow' }).session(session);
    const refundPaise = escrow ? calcRefundPaise(claimed) : 0;
    claimed.refundAmountPaise = refundPaise;
    claimed.refundAmount = fromPaise(refundPaise);
    if (escrow) {
      escrow.status = 'refunded';
      escrow.refundedAmount = fromPaise(refundPaise);
      escrow.refundedAmountPaise = refundPaise;
      await escrow.save({ session });
    }
    if (refundPaise > 0) {
      await Payment.create([{
        bookingId: claimed._id,
        userId: claimed.driverId,
        method: 'wallet',
        amount: fromPaise(refundPaise),
        amountPaise: refundPaise,
        status: 'refunded',
        meta: { reason: 'cancellation refund' },
      }], { session });
      await User.updateOne({ _id: claimed.driverId }, { $inc: walletDelta(refundPaise) }, { session });
      await recordRefund(claimed, refundPaise, 'cancellation', {}, session);
    }
    failAt('cancel:refund');
    await claimed.save({ session });
    return { booking: claimed, refundPaise, cancelledBy, isHostCancel: cancelledBy === 'host' };
  });

  if (outcome.isHostCancel) {
    const host = await User.findById(outcome.booking.hostId);
    await User.findByIdAndUpdate(outcome.booking.hostId, { $set: { rating: Math.max(1, host.rating - 0.1) } });
  }
  const populated = await Booking.findById(outcome.booking._id).populate('spotId', 'title address city isListed').populate('driverId', 'name phone').populate('hostId', 'name phone');
  emitBooking(populated, 'booking_cancelled');
  const spot = await Spot.findById(outcome.booking.spotId);
  if (spot?.autoHidden) {
    spot.isListed = true;
    spot.autoHidden = false;
    await spot.save();
    emitSpot(spot, 'spot_listed');
  } else if (spot?.isListed) {
    emitSpot(spot, 'spot_listed');
  }
  notify(outcome.booking.driverId, { type: 'cancelled', title: 'Booking cancelled', body: `Refund of ₹${fromPaise(outcome.refundPaise)} credited.` });
  notify(outcome.booking.hostId, { type: 'cancelled', title: 'Booking cancelled', body: outcome.cancelledBy === 'host' ? 'You cancelled this booking.' : 'Driver cancelled this booking.' });
  return populated;
}

async function extendBooking(bookingId, userId, minutes) {
  const initial = await Booking.findById(bookingId);
  if (!initial) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
  if (String(initial.driverId) !== String(userId)) throw Object.assign(new Error('Not your booking'), { status: 403, code: 'FORBIDDEN' });

  return withSpotLock(initial.spotId, async () => {
    const outcome = await withTransaction(async (session) => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
      if (String(booking.driverId) !== String(userId)) throw Object.assign(new Error('Not your booking'), { status: 403, code: 'FORBIDDEN' });
      if (!['confirmed', 'checkedIn'].includes(booking.status)) throw Object.assign(new Error('Cannot extend'), { status: 400, code: 'BAD_STATE' });
      const newEnd = new Date(booking.endTime.getTime() + minutes * 60 * 1000);
      const count = await overlapCount(booking.spotId, booking.startTime, newEnd, booking._id, session);
      const spot = await Spot.findById(booking.spotId).session(session);
      if (count >= spot.capacity) throw Object.assign(new Error('No availability for extension'), { status: 409, code: 'JUST_BOOKED' });

      const extraBasePaise = Math.round((minutes * valuePaise(spot, 'pricePerHour')) / 60);
      const extra = moneyBreakdownPaise(extraBasePaise);
      const driver = await User.findOneAndUpdate(
        { _id: userId, walletBalancePaise: { $gte: extra.totalAmountPaise } },
        { $inc: walletDelta(-extra.totalAmountPaise) },
        { new: true, session }
      );
      if (!driver) throw Object.assign(new Error('Insufficient wallet for extension'), { status: 402, code: 'INSUFFICIENT_FUNDS' });

      let payment = await Payment.findOne({ bookingId: booking._id, status: 'escrow' }).session(session);
      if (payment) {
        const nextAmount = valuePaise(payment, 'amount') + extra.totalAmountPaise;
        payment.amountPaise = nextAmount;
        payment.amount = fromPaise(nextAmount);
        await payment.save({ session });
      } else {
        [payment] = await Payment.create([{
          bookingId: booking._id,
          userId,
          method: 'wallet',
          amount: fromPaise(extra.totalAmountPaise),
          amountPaise: extra.totalAmountPaise,
          status: 'escrow',
          meta: { reason: 'extension' },
        }], { session });
      }

      booking.endTime = newEnd;
      const hostEarningPaise = valuePaise(booking, 'hostEarning') + extra.hostEarningPaise;
      const totalPaise = valuePaise(booking, 'totalAmount') + extra.totalAmountPaise;
      booking.hostEarningPaise = hostEarningPaise;
      booking.hostEarning = fromPaise(hostEarningPaise);
      booking.totalAmountPaise = totalPaise;
      booking.totalAmount = fromPaise(totalPaise);
      await booking.save({ session });
      await recordExtension(booking, extra, payment._id, session, String(newEnd.getTime()));
      failAt('extend:commit');
      return { booking, extra };
    });

    const populated = await Booking.findById(outcome.booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
    emitBooking(populated, 'booking_extended');
    notify(outcome.booking.hostId, {
      type: 'extended',
      title: 'Booking extended',
      body: `Extended by ${minutes} min. Extra ₹${fromPaise(outcome.extra.totalAmountPaise)} collected.`,
    });
    return populated;
  });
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

async function processNoShow(bookingId) {
  const outcome = await withTransaction(async (session) => {
    const claimed = await Booking.findOneAndUpdate(
      { _id: bookingId, status: 'confirmed' },
      { $set: { status: 'noShow', cancelledBy: 'system', cancelledAt: new Date() } },
      { new: true, session }
    );
    if (!claimed) return null;

    const refundPaise = calcRefundPaise(claimed);
    claimed.refundAmountPaise = refundPaise;
    claimed.refundAmount = fromPaise(refundPaise);
    const escrow = await Payment.findOneAndUpdate(
      { bookingId: claimed._id, status: 'escrow' },
      { $set: { status: 'refunded', refundedAmount: fromPaise(refundPaise), refundedAmountPaise: refundPaise } },
      { new: true, session }
    );
    if (escrow && refundPaise > 0) {
      await Payment.create([{
        bookingId: claimed._id,
        userId: claimed.driverId,
        method: 'wallet',
        amount: fromPaise(refundPaise),
        amountPaise: refundPaise,
        status: 'refunded',
        meta: { reason: 'no-show refund' },
      }], { session });
      await User.updateOne({ _id: claimed.driverId }, { $inc: walletDelta(refundPaise) }, { session });
      await recordRefund(claimed, refundPaise, 'no-show', {}, session);
    }
    await claimed.save({ session });
    return { booking: claimed, refundPaise };
  });
  if (!outcome) return null;

  await Spot.findByIdAndUpdate(outcome.booking.spotId, { $set: { isListed: true, autoHidden: false } });
  const spot = await Spot.findById(outcome.booking.spotId);
  emitSpot(spot, 'spot_listed');
  emitBooking(outcome.booking, 'booking_cancelled');
  notify(outcome.booking.driverId, { type: 'noShow', title: 'Booking cancelled', body: 'No-show: 50% refund credited.' });
  notify(outcome.booking.hostId, { type: 'noShow', title: 'No-show', body: 'Your spot was automatically re-listed.' });
  return outcome.booking;
}

async function chargeOverstay(bookingId, now = Date.now()) {
  return withTransaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking || booking.status !== 'checkedIn') return null;
    const previous = valuePaise(booking, 'overstayAmount');
    const feePaise = overstayFeePaise(booking.endTime, now);
    const increment = Math.max(0, feePaise - previous);
    if (increment <= 0) return null;

    const claimed = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'checkedIn', overstayAmountPaise: previous },
      { $set: { overstayAmountPaise: feePaise, overstayAmount: fromPaise(feePaise) } },
      { new: true, session }
    );
    if (!claimed) return null;

    const driver = await User.findById(claimed.driverId).session(session);
    const balance = valuePaise(driver, 'walletBalance');
    const charged = Math.min(balance, increment);
    const unpaid = increment - charged;
    if (charged > 0) {
      await User.updateOne({ _id: claimed.driverId }, { $inc: walletDelta(-charged) }, { session });
      await recordOverstay(claimed._id, charged, feePaise, session);
    }
    const previousUnpaid = valuePaise(claimed, 'overstayUnpaid');
    claimed.overstayUnpaidPaise = previousUnpaid + unpaid;
    claimed.overstayUnpaid = fromPaise(claimed.overstayUnpaidPaise);
    await claimed.save({ session });
    return { booking: claimed, chargedPaise: charged, unpaidPaise: unpaid };
  });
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
  cancelBooking, extendBooking, hostEarlyReturn, addReview, userName, processNoShow, chargeOverstay,
};
