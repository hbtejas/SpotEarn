const cron = require('node-cron');
const config = require('./config');
const { Booking, Spot, Payment, Notification, User } = require('./models');
const { emitSpot, emitBooking, notify } = require('./realtime');
const { fromPaise, overstayFeePaise, valuePaise } = require('./money');
const { processNoShow, chargeOverstay } = require('./services/booking.service');
const { resolveJobScheduler } = require('./queue/mode');
const { registerRepeats, startWorkers, closeQueue } = require('./queue');
const { log } = require('./logging');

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
  let processed = 0;
  for (const booking of noShows) {
    if (await processNoShow(booking._id)) processed += 1;
  }
  return processed;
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
      const result = await chargeOverstay(b._id, now);
      if (result && result.chargedPaise > 0) {
        charged++;
        notify(b.driverId, { type: 'overstay', title: 'Overstay charge', body: `₹${fromPaise(result.chargedPaise)} charged for extra parking time.` });
        notify(b.hostId, { type: 'overstay', title: 'Overstay alert', body: `Driver overstayed by ₹${fromPaise(valuePaise(result.booking, 'overstayAmount'))} worth of time.` });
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

async function runHoldExpiry() {
  const result = await expireHolds();
  if (result && result.length) {
    for (const b of result) {
      emitSpot(await Spot.findById(b.spotId), 'spot_listed');
      emitBooking(b, 'booking_cancelled');
    }
  }
}

async function runMinute() {
  await processNoShows();
  const r = await processRemindersAndOverstay();
  const { expirePendingPayments } = require('./services/youpi.service');
  const expiredPayments = await expirePendingPayments();
  if (r.upcoming || r.charged || expiredPayments) log('info', 'jobs.minute', { reminders: r.upcoming, overstayCharges: r.charged, youpiExpired: expiredPayments });
}

async function runSchedules() {
  const changed = await processSchedules();
  if (changed) log('info', 'jobs.schedules', { changed });
}

const jobHandlers = {
  expireHolds: runHoldExpiry,
  minute: runMinute,
  schedules: runSchedules,
};

async function startJobs() {
  if (!config.runJobs) return 'off';
  const mode = resolveJobScheduler(config);
  if (mode === 'bullmq') {
    await registerRepeats([
      { name: 'expireHolds', jobId: 'repeat-expire-holds', every: 5000 },
      { name: 'minute', jobId: 'repeat-minute', pattern: '* * * * *' },
      { name: 'schedules', jobId: 'repeat-schedules', pattern: '*/5 * * * *' },
    ]);
    const result = await startWorkers(jobHandlers);
    log('info', 'jobs.scheduler', { mode, started: result.started });
    return mode;
  }

  setInterval(() => {
    runHoldExpiry().catch((err) => log('error', 'jobs.expireHolds', { message: err.message }));
  }, 5000);
  cron.schedule('* * * * *', () => {
    runMinute().catch((err) => log('error', 'jobs.minute', { message: err.message }));
  });
  cron.schedule('*/5 * * * *', () => {
    runSchedules().catch((err) => log('error', 'jobs.schedules', { message: err.message }));
  });
  log('info', 'jobs.scheduler', { mode: 'cron' });
  return 'cron';
}

module.exports = {
  startJobs, expireHolds, processNoShows, processRemindersAndOverstay, processSchedules,
  runHoldExpiry, runMinute, runSchedules, jobHandlers, closeQueue,
};
