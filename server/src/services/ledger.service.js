const { LedgerEntry } = require('../models');
const { assertSafePaise, fromPaise, splitRefundPaise, toPaise, valuePaise } = require('../money');

const ACCOUNTS = {
  escrow: 'escrow',
  hostPayable: 'host_payable',
  hostWallet: 'host_wallet',
  platformRevenue: 'platform_revenue',
  gstPayable: 'gst_payable',
  payoutClearing: 'payout_clearing',
  payoutBank: 'payout_bank',
  driverRefundPayable: 'driver_refund_payable',
  paymentClearing: 'payment_clearing',
  userWallet: 'user_wallet',
};

function entryPaise(entry, field) {
  const paiseField = `${field}Paise`;
  if (entry[paiseField] != null) return assertSafePaise(entry[paiseField], paiseField);
  return toPaise(entry[field] || 0, field);
}

async function postTransaction(transactionId, entries, meta = {}, session = null) {
  const existingQuery = LedgerEntry.exists({ transactionId });
  if (session) existingQuery.session(session);
  const existing = await existingQuery;
  if (existing) return { transactionId, skipped: true };

  const normalized = entries
    .map((entry) => ({
      transactionId,
      account: entry.account,
      debitPaise: entryPaise(entry, 'debit'),
      creditPaise: entryPaise(entry, 'credit'),
      bookingId: entry.bookingId,
      paymentId: entry.paymentId,
      payoutId: entry.payoutId,
      meta: entry.meta || meta,
    }))
    .filter((entry) => entry.debitPaise !== 0 || entry.creditPaise !== 0)
    .map((entry, index) => ({
      ...entry,
      sequence: index,
      debit: fromPaise(entry.debitPaise),
      credit: fromPaise(entry.creditPaise),
    }));

  const debits = normalized.reduce((sum, entry) => sum + entry.debitPaise, 0);
  const credits = normalized.reduce((sum, entry) => sum + entry.creditPaise, 0);
  assertSafePaise(debits, 'ledgerDebits');
  assertSafePaise(credits, 'ledgerCredits');
  if (debits !== credits) {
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
    { account: ACCOUNTS.escrow, debitPaise: valuePaise(booking, 'totalAmount'), bookingId: booking._id, paymentId },
    { account: ACCOUNTS.hostPayable, creditPaise: valuePaise(booking, 'hostEarning'), bookingId: booking._id, paymentId },
    { account: ACCOUNTS.platformRevenue, creditPaise: valuePaise(booking, 'commission'), bookingId: booking._id, paymentId },
    { account: ACCOUNTS.gstPayable, creditPaise: valuePaise(booking, 'gst'), bookingId: booking._id, paymentId },
  ];
}

async function recordConfirmation(booking, paymentId, session = null) {
  return postTransaction(`booking-confirm:${booking._id}`, confirmationEntries(booking, paymentId), { event: 'booking_confirmed' }, session);
}

async function recordRelease(booking, session = null) {
  const hostEarning = valuePaise(booking, 'hostEarning');
  return postTransaction(`booking-release:${booking._id}`, [
    { account: ACCOUNTS.hostPayable, debitPaise: hostEarning, bookingId: booking._id },
    { account: ACCOUNTS.hostWallet, creditPaise: hostEarning, bookingId: booking._id },
  ], { event: 'host_release' }, session);
}

async function recordRefund(booking, refundPaise, reason = 'cancellation', overrides = {}, session = null) {
  const refund = assertSafePaise(refundPaise, 'refundPaise');
  if (refund <= 0) return { skipped: true };
  const parts = splitRefundPaise(
    refund,
    overrides.hostEarningPaise ?? valuePaise(booking, 'hostEarning'),
    overrides.commissionPaise ?? valuePaise(booking, 'commission'),
    overrides.gstPaise ?? valuePaise(booking, 'gst')
  );
  const entries = [];
  if (parts.hostPayable > 0) entries.push({ account: ACCOUNTS.hostPayable, debitPaise: parts.hostPayable, bookingId: booking._id });
  if (parts.platformRevenue > 0) entries.push({ account: ACCOUNTS.platformRevenue, debitPaise: parts.platformRevenue, bookingId: booking._id });
  if (parts.gstPayable > 0) entries.push({ account: ACCOUNTS.gstPayable, debitPaise: parts.gstPayable, bookingId: booking._id });
  entries.push({ account: ACCOUNTS.escrow, creditPaise: refund, bookingId: booking._id });
  return postTransaction(`booking-refund:${booking._id}:${reason}`, entries, { event: 'refund', reason }, session);
}

async function recordExtension(booking, extra, paymentId, session = null, suffix = '') {
  const total = assertSafePaise(extra.totalAmountPaise, 'extensionTotalPaise');
  if (total <= 0) return { skipped: true };
  return postTransaction(`booking-extension:${booking._id}:${suffix || total}`, [
    { account: ACCOUNTS.escrow, debitPaise: total, bookingId: booking._id, paymentId },
    { account: ACCOUNTS.hostPayable, creditPaise: extra.hostEarningPaise, bookingId: booking._id, paymentId },
    { account: ACCOUNTS.platformRevenue, creditPaise: extra.commissionPaise, bookingId: booking._id, paymentId },
    { account: ACCOUNTS.gstPayable, creditPaise: extra.gstPaise, bookingId: booking._id, paymentId },
  ], { event: 'booking_extended' }, session);
}

async function recordPayout(payout, session = null) {
  const amount = valuePaise(payout, 'amount');
  return postTransaction(`payout:${payout._id}`, [
    { account: ACCOUNTS.hostWallet, debitPaise: amount, payoutId: payout._id },
    { account: ACCOUNTS.payoutClearing, creditPaise: amount, payoutId: payout._id },
  ], { event: 'payout_requested' }, session);
}

async function recordPayoutReversal(payout, session = null) {
  const amount = valuePaise(payout, 'amount');
  return postTransaction(`payout-reversal:${payout._id}`, [
    { account: ACCOUNTS.payoutClearing, debitPaise: amount, payoutId: payout._id },
    { account: ACCOUNTS.hostWallet, creditPaise: amount, payoutId: payout._id },
  ], { event: 'payout_reversed' }, session);
}

async function recordPayoutSettlement(payout, session = null) {
  const amount = valuePaise(payout, 'amount');
  return postTransaction(`payout-settlement:${payout._id}`, [
    { account: ACCOUNTS.payoutClearing, debitPaise: amount, payoutId: payout._id },
    { account: ACCOUNTS.payoutBank, creditPaise: amount, payoutId: payout._id },
  ], { event: 'payout_paid' }, session);
}

async function recordTopup(payment, session = null) {
  const amount = valuePaise(payment, 'amount');
  return postTransaction(`wallet-topup:${payment._id}`, [
    { account: ACCOUNTS.paymentClearing, debitPaise: amount, paymentId: payment._id },
    { account: ACCOUNTS.userWallet, creditPaise: amount, paymentId: payment._id },
  ], { event: 'wallet_topup' }, session);
}

async function recordOverstay(bookingId, chargedPaise, feePaise, session = null) {
  const amount = assertSafePaise(chargedPaise, 'chargedPaise');
  if (amount <= 0) return { skipped: true };
  const suffix = assertSafePaise(feePaise, 'feePaise');
  return postTransaction(`overstay:${bookingId}:${suffix}`, [
    { account: ACCOUNTS.userWallet, debitPaise: amount, bookingId },
    { account: ACCOUNTS.platformRevenue, creditPaise: amount, bookingId },
  ], { event: 'overstay_charge' }, session);
}

module.exports = {
  ACCOUNTS,
  postTransaction,
  recordConfirmation,
  recordRelease,
  recordRefund,
  recordExtension,
  recordPayout,
  recordPayoutReversal,
  recordPayoutSettlement,
  recordTopup,
  recordOverstay,
};
