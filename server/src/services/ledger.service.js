const { LedgerEntry } = require('../models');
const { RUPEE } = require('../utils');

const ACCOUNTS = {
  escrow: 'escrow',
  hostPayable: 'host_payable',
  hostWallet: 'host_wallet',
  platformRevenue: 'platform_revenue',
  gstPayable: 'gst_payable',
  payoutClearing: 'payout_clearing',
  driverRefundPayable: 'driver_refund_payable',
  paymentClearing: 'payment_clearing',
  userWallet: 'user_wallet',
};

async function postTransaction(transactionId, entries, meta = {}, session = null) {
  const existingQuery = LedgerEntry.exists({ transactionId });
  if (session) existingQuery.session(session);
  const existing = await existingQuery;
  if (existing) return { transactionId, skipped: true };
  const normalized = entries
    .filter((entry) => RUPEE(entry.debit || 0) !== 0 || RUPEE(entry.credit || 0) !== 0)
    .map((entry, index) => ({
      transactionId,
      sequence: index,
      account: entry.account,
      debit: RUPEE(entry.debit || 0),
      credit: RUPEE(entry.credit || 0),
      bookingId: entry.bookingId,
      paymentId: entry.paymentId,
      payoutId: entry.payoutId,
      meta: entry.meta || meta,
    }));
  const debits = RUPEE(normalized.reduce((sum, entry) => sum + entry.debit, 0));
  const credits = RUPEE(normalized.reduce((sum, entry) => sum + entry.credit, 0));
  if (Math.abs(debits - credits) > 0.01) {
    throw new Error(`[ledger] unbalanced transaction ${transactionId}: debit ${debits}, credit ${credits}`);
  }
  if (normalized.length) {
    try {
      await LedgerEntry.insertMany(normalized, { ordered: false, ...(session ? { session } : {}) });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  return { transactionId, debits, credits };
}

function confirmationEntries(booking, paymentId) {
  return [
    { account: ACCOUNTS.escrow, debit: booking.totalAmount, bookingId: booking._id, paymentId },
    { account: ACCOUNTS.hostPayable, credit: booking.hostEarning, bookingId: booking._id, paymentId },
    { account: ACCOUNTS.platformRevenue, credit: booking.commission, bookingId: booking._id, paymentId },
    { account: ACCOUNTS.gstPayable, credit: booking.gst, bookingId: booking._id, paymentId },
  ];
}

async function recordConfirmation(booking, paymentId, session = null) {
  return postTransaction(`booking-confirm:${booking._id}`, confirmationEntries(booking, paymentId), { event: 'booking_confirmed' }, session);
}

async function recordRelease(booking) {
  return postTransaction(`booking-release:${booking._id}`, [
    { account: ACCOUNTS.hostPayable, debit: booking.hostEarning, bookingId: booking._id },
    { account: ACCOUNTS.hostWallet, credit: booking.hostEarning, bookingId: booking._id },
  ], { event: 'host_release' });
}

async function recordRefund(booking, refund, reason = 'cancellation', overrides = {}) {
  let remaining = RUPEE(refund);
  if (remaining <= 0) return { skipped: true };
  const hostEarning = RUPEE(overrides.hostEarning ?? booking.hostEarning);
  const commission = RUPEE(overrides.commission ?? booking.commission);
  const gst = RUPEE(overrides.gst ?? booking.gst);
  const entries = [];
  const hostPart = RUPEE(Math.min(hostEarning, remaining));
  if (hostPart > 0) { entries.push({ account: ACCOUNTS.hostPayable, debit: hostPart, bookingId: booking._id }); remaining = RUPEE(remaining - hostPart); }
  const revenuePart = RUPEE(Math.min(commission, remaining));
  if (revenuePart > 0) { entries.push({ account: ACCOUNTS.platformRevenue, debit: revenuePart, bookingId: booking._id }); remaining = RUPEE(remaining - revenuePart); }
  const gstPart = RUPEE(Math.min(gst, remaining));
  if (gstPart > 0) { entries.push({ account: ACCOUNTS.gstPayable, debit: gstPart, bookingId: booking._id }); remaining = RUPEE(remaining - gstPart); }
  if (remaining > 0) entries.push({ account: ACCOUNTS.platformRevenue, debit: RUPEE(remaining), bookingId: booking._id });
  entries.push({ account: ACCOUNTS.escrow, credit: RUPEE(refund), bookingId: booking._id });
  return postTransaction(`booking-refund:${booking._id}:${reason}`, entries, { event: 'refund', reason });
}

async function recordPayout(payout) {
  return postTransaction(`payout:${payout._id}`, [
    { account: ACCOUNTS.hostWallet, debit: payout.amount, payoutId: payout._id },
    { account: ACCOUNTS.payoutClearing, credit: payout.amount, payoutId: payout._id },
  ], { event: 'payout_requested' });
}

module.exports = { ACCOUNTS, postTransaction, recordConfirmation, recordRelease, recordRefund, recordPayout };
