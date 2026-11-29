const cron = require('node-cron');
const config = require('./config');
const { Booking, Spot, Payment, Notification, User } = require('./models');
const { emitSpot, emitBooking, notify } = require('./realtime');
const { RUPEE, overstayFee, randomDigits } = require('./utils');

async function expireHolds() {
  const expired = await Booking.find({ status: 'hold', holdExpiresAt: { $lt: new Date() } }).limit(50);
  for (const b of expired) {
    b.status = 'cancelled';
    b.cancelledAt = new Date();
    b.cancelledBy = 'system';
    b.cancelReason = 'hold expired';
    await b.save();
  }
  return expired;
}

async function processNoShows() {
  const cutoff = new Date(Date.now() - config.lateCheckinMinutes * 60 * 1000);
  const noShows = await Booking.find({
    status: 'confirmed',
    startTime: { $lte: cutoff },
    '$or': [{ checkedInAt: { $exists: false } }, { checkedInAt: null }],
  });
  for (const b of noShows) {
    b.status = 'noShow';
    b.cancelledBy = 'system';
    b.cancelledAt = new Date();
    await b.save();
    await Payment.findOneAndUpdate(
      { bookingId: b._id, status: 'escrow' },
      { $set: { status: 'refunded', refundedAmount: RUPEE(b.totalAmount * 0.5) } }
    );
    await Payment.create({
      bookingId: b._id,
      userId: b.driverId,
      method: 'wallet',
      amount: RUPEE(b.totalAmount * 0.5),
      status: 'refunded',
      meta: { reason: 'no-show refund' },
    });
    await User.findByIdAndUpdate(b.driverId, { $inc: { walletBalance: RUPEE(b.totalAmount * 0.5) } });
    await Spot.findByIdAndUpdate(b.spotId, { $set: { isListed: true, autoHidden: false } });
    emitSpot(await Spot.findById(b.spotId), 'spot_listed');
    emitBooking(b, 'booking_cancelled');
    notify(b.driverId, { type: 'noShow', title: 'Booking cancelled', body: 'No-show: 50% refund credited.' });
    notify(b.hostId, { type: 'noShow', title: 'No-show', body: 'Your spot was automatically re-listed.' });
  }
  return noShows.length;
}

async function processRemindersAndOverstay() {
  const now = Date.now();
  const upcoming = await Booking.find({
    status: { $in: ['confirmed', 'checkedIn'] },
    reminded15: false,
    endTime: { $lte: new Date(now + 15 * 60 * 1000), $gt: new Date() },
  });
  for (const b of upcoming) {
    b.reminded15 = true;
    await b.save();
    notify(b.hostId, { type: 'reminder', title: 'Return soon', body: `${b.vehicleNumber || 'Driver'} returns in ~15 min.` });
  }

  const active = await Booking.find({ status: 'checkedIn' });
  let charged = 0;
  for (const b of active) {
    const end = new Date(b.endTime).getTime();
    if (now > end) {
      const fee = overstayFee(b.endTime, now);
      if (fee > 0 && b.overstayAmount === 0) {
        b.overstayAmount = fee;
        const updated = await User.findByIdAndUpdate(b.driverId, { $inc: { walletBalance: -fee } }, { new: true });
        if (updated.walletBalance < 0) {
          b.overstayUnpaid = -updated.walletBalance;
          await User.findByIdAndUpdate(b.driverId, { $set: { walletBalance: 0 } });
        }
        await b.save();
        charged++;
        notify(b.driverId, { type: 'overstay', title: 'Overstay charge', body: `₹${fee} charged for extra parking time.` });
        notify(b.hostId, { type: 'overstay', title: 'Overstay alert', body: `Driver overstayed by ₹${fee} worth of time.` });
      }
    }
  }

  const renewals = await Booking.find({ type: 'monthly', autoRenew: true, renewalReminded: false, endTime: { $gt: new Date(), $lte: new Date(now + 3 * 86400000) } });
  for (const b of renewals) {
    b.renewalReminded = true;
    await b.save();
    await notify(b.driverId, { type: 'renewal', title: 'Monthly pass renewal due', body: `Your pass ends ${new Date(b.endTime).toLocaleDateString('en-IN')}. Auto-renew is on; renew from My Bookings.` });
    await notify(b.hostId, { type: 'renewal', title: 'Resident pass renewal', body: 'A monthly pass is due for renewal in 3 days.' });
  }
  return { upcoming: upcoming.length, charged, renewals: renewals.length };
}

async function processSchedules() {
  const spots = await Spot.find({ 'autoSchedule.days': { $exists: true, $ne: [] } });
  let changed = 0;
  const now = new Date();
  const day = now.getDay();
  const hhmm = now.toTimeString().slice(0, 5);
  for (const spot of spots) {
    const { start: winStart, end: winEnd } = spot.autoSchedule;
    const inWindow = winStart <= winEnd ? hhmm >= winStart && hhmm < winEnd : hhmm >= winStart || hhmm < winEnd;
    if (spot.isListed) {
      const outside = !spot.autoSchedule.days.includes(day) || !inWindow;
      if (outside) {
        const active = await Booking.countDocuments({ spotId: spot._id, status: { $in: ['hold', 'confirmed', 'checkedIn'] } });
        if (active === 0) {
          spot.isListed = false;
          await spot.save();
          emitSpot(spot, 'spot_unlisted');
          changed++;
        }
      }
    } else {
      const inside = spot.autoSchedule.days.includes(day) && inWindow;
      const active = inside ? await Booking.countDocuments({ spotId: spot._id, status: { $in: ['hold', 'confirmed', 'checkedIn'] } }) : 0;
      if (inside && spot.status === 'approved' && active === 0 && !spot.manualPaused && !spot.autoHidden) {
        spot.isListed = true;
        await spot.save();
        emitSpot(spot, 'spot_listed');
        changed++;
      }
    }
  }
  return changed;
}

function startJobs() {
  if (!config.runJobs) return;
  setInterval(async () => {
    try {
      const result = await expireHolds();
      if (result && result.length) {
        for (const b of result) {
          emitSpot(await Spot.findById(b.spotId), 'spot_listed');
          emitBooking(b, 'booking_cancelled');
        }
      }
    } catch (err) {
      console.error('[jobs] expireHolds', err.message);
    }
  }, 5000);

  cron.schedule('* * * * *', async () => {
    try {
      await processNoShows();
      const r = await processRemindersAndOverstay();
      const { expirePendingPayments } = require('./services/youpi.service');
      const expiredPayments = await expirePendingPayments();
      if (r.upcoming || r.charged || expiredPayments) console.log(`[jobs] reminders=${r.upcoming} overstayCharges=${r.charged} youpiExpired=${expiredPayments}`);
    } catch (err) {
      console.error('[jobs] minute', err.message);
    }
  });

  cron.schedule('*/5 * * * *', async () => {
    try {
      const changed = await processSchedules();
      if (changed) console.log(`[jobs] schedule changed ${changed} spots`);
    } catch (err) {
      console.error('[jobs] schedule', err.message);
    }
  });
}

module.exports = { startJobs, expireHolds, processNoShows, processRemindersAndOverstay, processSchedules };
