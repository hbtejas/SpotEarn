const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../config');
const { Payment, Booking, User, Spot, YoupiWebhookDelivery } = require('../models');
const { fromPaise, toPaise, valuePaise } = require('../money');
const { randomDigits, tokenFor } = require('../utils');
const { emitBooking, emitSpot, emitToUser, notify } = require('../realtime');
const { recordConfirmation, postTransaction, ACCOUNTS } = require('./ledger.service');
const youpi = require('./youpi.client');

const TERMINAL = new Set(['RECONCILED', 'FAILED', 'EXPIRED', 'CANCELLED']);

function enabled() {
  return config.youpi.enabled || config.youpi.mock;
}

function dto(payment) {
  const amountPaise = payment.amountPaise ?? toPaise(payment.amount);
  return {
    _id: payment._id,
    orderId: payment.gatewayOrderId,
    gatewayOrderId: payment.gatewayOrderId,
    gatewayPaymentId: payment.youpiPaymentId,
    amount: fromPaise(amountPaise),
    amountPaise,
    currency: payment.currency || 'INR',
    purpose: payment.purpose,
    method: payment.method,
    gateway: payment.gateway,
    bookingId: payment.bookingId,
    status: payment.lifecycleStatus || String(payment.status || 'unknown').toUpperCase(),
    gatewayStatus: payment.gatewayStatus,
    checkoutUrl: payment.metadata?.checkoutUrl || null,
    utr: payment.utr || null,
    verificationLevel: payment.verificationLevel,
    settlementState: payment.settlementState,
    expiresAt: payment.expiresAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

function mapGatewayStatus(status) {
  if (['INITIATED', 'ACTIVE', 'QUEUED', 'PROCESSING'].includes(status)) return 'PENDING';
  if (status === 'SUCCESS') return 'OBSERVED';
  if (status === 'FAILED') return 'FAILED';
  if (status === 'EXPIRED') return 'EXPIRED';
  if (status === 'CANCELLED') return 'CANCELLED';
  return null;
}

function paise(value) {
  return toPaise(value);
}

function assertAmount(payment, payload) {
  const expected = payment.expectedAmountPaise ?? payment.amountPaise ?? toPaise(payment.amount);
  const received = payload.amountPaise != null ? Number(payload.amountPaise) : paise(payload.amount);
  if (!Number.isSafeInteger(received) || received !== expected) throw Object.assign(new Error('Payment amount mismatch'), { status: 409, code: 'AMOUNT_MISMATCH' });
  if (payload.currency && payload.currency !== (payment.currency || 'INR')) throw Object.assign(new Error('Payment currency mismatch'), { status: 409, code: 'CURRENCY_MISMATCH' });
  if (payment.youpiPaymentId && payload.paymentId && payload.paymentId !== payment.youpiPaymentId) throw Object.assign(new Error('Payment ID mismatch'), { status: 409, code: 'PAYMENT_ID_MISMATCH' });
}

async function createOrder(userId, { bookingId, amount, purpose }) {
  if (!enabled()) throw Object.assign(new Error('YouPI payments are not enabled'), { status: 503, code: 'YOUPI_DISABLED' });
  const user = await User.findById(userId);
  if (!user) throw Object.assign(new Error('User not found'), { status: 404, code: 'NOT_FOUND' });

  let booking = null;
  const paymentPurpose = purpose === 'wallet_topup' ? 'wallet_topup' : 'booking';
  let paymentPaise;
  if (paymentPurpose === 'booking') {
    if (!bookingId) throw Object.assign(new Error('Booking is required'), { status: 400, code: 'BAD_REQUEST' });
    booking = await Booking.findById(bookingId);
    if (!booking) throw Object.assign(new Error('Booking not found'), { status: 404, code: 'NOT_FOUND' });
    if (String(booking.driverId) !== String(userId)) throw Object.assign(new Error('Not your booking'), { status: 403, code: 'FORBIDDEN' });
    if (booking.status !== 'hold' || !booking.holdExpiresAt || booking.holdExpiresAt < new Date()) throw Object.assign(new Error('Hold expired'), { status: 400, code: 'HOLD_EXPIRED' });
    paymentPaise = valuePaise(booking, 'totalAmount');
    const existing = await Payment.findOne({ bookingId, gateway: 'youpi', purpose: 'booking', lifecycleStatus: { $in: ['CREATED', 'PENDING', 'OBSERVED'] } });
    if (existing?.metadata?.checkoutUrl) return dto(existing);
  } else {
    paymentPaise = toPaise(amount);
    if (paymentPaise < config.youpi.topupMinPaise || paymentPaise > config.youpi.topupMaxPaise) {
      throw Object.assign(new Error(`Top-up must be between ₹${fromPaise(config.youpi.topupMinPaise)} and ₹${fromPaise(config.youpi.topupMaxPaise)}`), { status: 400, code: 'BAD_AMOUNT' });
    }
    const existing = await Payment.findOne({ userId, gateway: 'youpi', purpose: 'wallet_topup', amountPaise: paymentPaise, lifecycleStatus: { $in: ['CREATED', 'PENDING', 'OBSERVED'] } });
    if (existing?.metadata?.checkoutUrl) return dto(existing);
  }

  const orderId = `SPOT-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const payment = await Payment.create({
    userId,
    bookingId: booking?._id,
    method: 'youpi',
    gateway: 'youpi',
    purpose: paymentPurpose,
    amount: fromPaise(paymentPaise),
    amountPaise: paymentPaise,
    expectedAmountPaise: paymentPaise,
    currency: 'INR',
    status: 'created',
    lifecycleStatus: 'CREATED',
    gatewayOrderId: orderId,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    metadata: { description: booking ? `Parking booking ${booking._id}` : 'SpotEarn wallet top-up' },
  });

  try {
    const session = await youpi.createPayment({
      orderId,
      amount: fromPaise(paymentPaise).toFixed(2),
      currency: 'INR',
      customer: { name: user.name, phoneNumber: user.phone, email: user.email || undefined },
      description: booking ? 'SpotEarn parking booking' : 'SpotEarn wallet top-up',
      returnUrl: `${config.clientOrigin}${booking ? `/app/booking/${booking._id}` : '/app/earnings'}`,
      metadata: { paymentId: String(payment._id), userId: String(userId), bookingId: booking ? String(booking._id) : null, purpose: paymentPurpose },
    });
    payment.lifecycleStatus = mapGatewayStatus(session.status) || 'PENDING';
    payment.gatewayStatus = session.status;
    payment.youpiPaymentId = session.paymentId;
    payment.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    payment.metadata = { ...payment.metadata, checkoutUrl: session.checkoutUrl, queuePosition: session.queuePosition };
    await payment.save();
    if (booking) {
      booking.holdExpiresAt = new Date(Math.max(new Date(booking.holdExpiresAt).getTime(), Date.now() + 10 * 60 * 1000));
      await booking.save();
    }
    return dto(payment);
  } catch (error) {
    payment.lifecycleStatus = 'FAILED';
    payment.failureReason = error.message;
    await payment.save();
    throw error;
  }
}

async function getStatus(userId, orderId) {
  const payment = await Payment.findOne({ gatewayOrderId: orderId, userId });
  if (!payment) throw Object.assign(new Error('Payment not found'), { status: 404, code: 'NOT_FOUND' });
  if (TERMINAL.has(payment.lifecycleStatus)) return dto(payment);
  if (payment.youpiPaymentId && enabled()) {
    try {
      const remote = await youpi.getPayment(payment.youpiPaymentId);
      const mapped = mapGatewayStatus(remote.status);
      if (mapped && mapped !== 'PENDING' && payment.lifecycleStatus !== 'RECONCILED') {
        payment.gatewayStatus = remote.status;
        payment.verificationLevel = remote.verificationLevel;
        payment.lifecycleStatus = mapped;
        if (mapped === 'OBSERVED') payment.observedAt = payment.observedAt || new Date();
        await payment.save();
      }
    } catch (error) {
      if (error.status !== 404) console.warn('[youpi] status refresh failed:', error.message);
    }
  }
  return dto(payment);
}

async function cancelOrder(userId, orderId) {
  const payment = await Payment.findOne({ gatewayOrderId: orderId, userId });
  if (!payment) throw Object.assign(new Error('Payment not found'), { status: 404, code: 'NOT_FOUND' });
  if (payment.lifecycleStatus === 'RECONCILED') throw Object.assign(new Error('Payment already reconciled'), { status: 409, code: 'ALREADY_RECONCILED' });
  if (payment.lifecycleStatus === 'CANCELLED') return dto(payment);
  if (payment.youpiPaymentId && enabled()) await youpi.cancelPayment(payment.youpiPaymentId);
  payment.lifecycleStatus = 'CANCELLED';
  payment.gatewayStatus = 'CANCELLED';
  payment.cancelledAt = new Date();
  await payment.save();
  return dto(payment);
}

async function reconcilePayment(payment, payload) {
  const session = await mongoose.startSession();
  let outcome = { booking: null, wallet: null, late: false };
  try {
    await session.withTransaction(async () => {
      const current = await Payment.findById(payment._id).session(session);
      if (!current || current.lifecycleStatus === 'RECONCILED') { outcome.duplicate = true; return; }
      assertAmount(current, payload);
      const terminalBefore = ['CANCELLED', 'EXPIRED', 'FAILED'].includes(current.lifecycleStatus);
      if (payload.utr) {
        const duplicateUtr = await Payment.findOne({ utr: payload.utr, _id: { $ne: current._id } }).session(session);
        if (duplicateUtr) throw Object.assign(new Error('UTR already used'), { status: 409, code: 'DUPLICATE_UTR' });
      }
      current.lifecycleStatus = 'RECONCILED';
      current.gatewayStatus = 'RECONCILED';
      current.settlementState = payload.settlementState || 'RECONCILED';
      current.verificationLevel = payload.verificationLevel;
      current.utr = payload.utr;
      current.reconciledAt = new Date();
      current.fulfilledAt = new Date();
      if (terminalBefore) {
        current.status = 'due';
        current.failureReason = 'Settlement arrived after the payment session was cancelled or expired';
        current.metadata = { ...(current.metadata || {}), refundRequired: true };
        outcome.late = true;
      } else if (current.purpose === 'wallet_topup') {
        const amountPaise = valuePaise(current, 'amount');
        await User.updateOne(
          { _id: current.userId },
          { $inc: { walletBalancePaise: amountPaise, walletBalance: fromPaise(amountPaise) } },
          { session }
        );
        current.status = 'released';
        await postTransaction(`wallet-topup:${current._id}`, [
          { account: ACCOUNTS.paymentClearing, debitPaise: amountPaise, paymentId: current._id },
          { account: ACCOUNTS.userWallet, creditPaise: amountPaise, paymentId: current._id },
        ], { event: 'wallet_topup' }, session);
        outcome.wallet = current;
      } else {
        const booking = await Booking.findById(current.bookingId).session(session);
        if (!booking || !['hold', 'confirmed'].includes(booking.status) || (booking.status === 'hold' && booking.holdExpiresAt < new Date())) {
          current.status = 'due';
          current.failureReason = 'Settlement arrived after the booking hold expired or was cancelled';
          current.metadata = { ...(current.metadata || {}), refundRequired: true };
          outcome.late = true;
        } else {
          booking.status = 'confirmed';
          booking.qrToken = booking.qrToken || tokenFor();
          booking.gateOtp = booking.gateOtp || randomDigits(4);
          booking.paymentId = current._id;
          await booking.save({ session });
          current.status = 'escrow';
          await recordConfirmation(booking, current._id, session);
          outcome.booking = booking;
        }
      }
      await current.save({ session });
    });
  } finally {
    await session.endSession();
  }

  if (outcome.duplicate) return { duplicate: true };
  if (outcome.wallet) {
    const wallet = await User.findById(outcome.wallet.userId);
    emitToUser(outcome.wallet.userId, 'wallet_updated', { walletBalance: fromPaise(valuePaise(wallet, 'walletBalance')) });
    notify(outcome.wallet.userId, { type: 'wallet_topup', title: 'Wallet topped up', body: `₹${fromPaise(valuePaise(outcome.wallet, 'amount'))} added to your wallet.` });
  }
  if (outcome.booking) {
    const populated = await Booking.findById(outcome.booking._id).populate('spotId', 'title address city').populate('driverId', 'name phone').populate('hostId', 'name phone');
    const spot = populated.spotId ? await Spot.findById(populated.spotId._id || populated.spotId) : null;
    if (spot && spot.capacity <= 1 && spot.isListed) {
      spot.isListed = false;
      spot.autoHidden = true;
      await spot.save();
      emitSpot(spot, 'spot_unlisted');
    }
    emitBooking(populated, 'spot_booked');
    notify(populated.hostId?._id || populated.hostId, { type: 'booking_confirmed', title: 'Spot booked!', body: `Payment received for ${populated.driverId?.name || 'a driver'}.` });
  }
  if (outcome.late) {
    notify(payment.userId, { type: 'payment_review', title: 'Payment received', body: 'Your payment arrived after the hold expired. Support will review it.' });
  }
  return { duplicate: false, ...outcome };
}

async function handleWebhookEvent(payload) {
  const event = payload.event || payload.gatewayEvent;
  const payment = await Payment.findOne({ gatewayOrderId: payload.orderId, gateway: 'youpi' });
  if (!payment) throw Object.assign(new Error('Unknown payment order'), { status: 404, code: 'ORDER_NOT_FOUND' });
  if (payment.youpiPaymentId && payload.paymentId !== payment.youpiPaymentId) throw Object.assign(new Error('Payment ID mismatch'), { status: 409, code: 'PAYMENT_ID_MISMATCH' });
  assertAmount(payment, payload);

  if (event === 'RECONCILED') {
    if (payload.settlementState !== 'RECONCILED' || (payload.method && payload.method !== 'UPI')) {
      throw Object.assign(new Error('Payment is not in a reconciled UPI settlement state'), { status: 409, code: 'NOT_RECONCILED' });
    }
    if (!payload.utr) throw Object.assign(new Error('Missing UTR'), { status: 422, code: 'MISSING_UTR' });
    const remote = await youpi.getPayment(payment.youpiPaymentId);
    if (remote.status !== 'SUCCESS' || (remote.verificationLevel != null && remote.verificationLevel < 2)) {
      throw Object.assign(new Error('Gateway settlement is not verified'), { status: 409, code: 'NOT_RECONCILED' });
    }
    return reconcilePayment(payment, payload);
  }

  if (event === 'OBSERVED_SUCCESS' || event === 'SUCCESS') {
    if (['CANCELLED', 'EXPIRED', 'FAILED'].includes(payment.lifecycleStatus)) return { ignored: true };
    if (payment.lifecycleStatus !== 'RECONCILED') {
      if (payload.utr) {
        const duplicateUtr = await Payment.findOne({ utr: payload.utr, _id: { $ne: payment._id } });
        if (duplicateUtr) throw Object.assign(new Error('UTR already used'), { status: 409, code: 'DUPLICATE_UTR' });
      }
      payment.lifecycleStatus = 'OBSERVED';
      payment.gatewayStatus = event;
      payment.settlementState = payload.settlementState || 'NOT_RECONCILED';
      payment.verificationLevel = payload.verificationLevel;
      payment.utr = payload.utr || payment.utr;
      payment.observedAt = new Date();
      await payment.save();
    }
    return { observed: true };
  }

  if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(event)) {
    if (payment.lifecycleStatus !== 'RECONCILED') {
      payment.lifecycleStatus = event;
      payment.gatewayStatus = event;
      payment.failureReason = payload.reason || payload.message || event;
      await payment.save();
    }
    return { terminal: event };
  }
  return { ignored: true };
}

async function processWebhook(rawBody, headers) {
  if (!config.youpi.webhookSecret) throw Object.assign(new Error('Webhook secret is not configured'), { status: 503, code: 'WEBHOOK_NOT_CONFIGURED' });
  const timestamp = headers['x-gateway-timestamp'];
  const signatureV2 = headers['x-gateway-signature-v2'];
  const signature = headers['x-gateway-signature'];
  if (!timestamp || (!signatureV2 && !signature)) throw Object.assign(new Error('Missing webhook signature'), { status: 401, code: 'INVALID_SIGNATURE' });
  const age = Math.abs(Date.now() - Number(timestamp));
  if (!Number.isFinite(age) || age > config.youpi.webhookToleranceMs) throw Object.assign(new Error('Stale webhook delivery'), { status: 401, code: 'STALE_WEBHOOK' });
  const expected = signatureV2
    ? youpi.sign(config.youpi.webhookSecret, `${timestamp}.${rawBody.toString('utf8')}`)
    : youpi.sign(config.youpi.webhookSecret, rawBody);
  if (!youpi.safeEqual(signatureV2 || signature, expected)) throw Object.assign(new Error('Invalid webhook signature'), { status: 401, code: 'INVALID_SIGNATURE' });

  const payload = JSON.parse(rawBody.toString('utf8'));
  const deliveryId = headers['x-gateway-delivery-id'] || payload.deliveryId;
  if (!deliveryId) throw Object.assign(new Error('Missing delivery ID'), { status: 400, code: 'MISSING_DELIVERY_ID' });
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  let delivery = await YoupiWebhookDelivery.findOne({ provider: 'youpi', deliveryId });
  if (delivery?.status === 'processed') return { duplicate: true, received: true };
  if (delivery?.status === 'processing' && Date.now() - new Date(delivery.updatedAt).getTime() < 120000) return { duplicate: true, received: true };
  if (!delivery) {
    try {
      delivery = await YoupiWebhookDelivery.create({ provider: 'youpi', deliveryId, event: payload.event, payloadHash, payload });
    } catch (error) {
      if (error.code !== 11000) throw error;
      delivery = await YoupiWebhookDelivery.findOne({ provider: 'youpi', deliveryId });
      if (delivery?.status === 'processed') return { duplicate: true, received: true };
    }
  }
  delivery.status = 'processing';
  delivery.lastError = undefined;
  await delivery.save();
  try {
    const result = await handleWebhookEvent(payload);
    delivery.status = 'processed';
    await delivery.save();
    return { ...result, received: true };
  } catch (error) {
    delivery.status = 'failed';
    delivery.lastError = error.message;
    await delivery.save();
    throw error;
  }
}

async function expirePendingPayments() {
  if (!enabled()) return 0;
  const payments = await Payment.find({ gateway: 'youpi', lifecycleStatus: { $in: ['PENDING', 'OBSERVED'] }, expiresAt: { $lt: new Date() } }).limit(50);
  let updated = 0;
  for (const payment of payments) {
    if (payment.youpiPaymentId) {
      try {
        const remote = await youpi.getPayment(payment.youpiPaymentId);
        const mapped = mapGatewayStatus(remote.status);
        if (mapped === 'EXPIRED' || mapped === 'FAILED' || mapped === 'CANCELLED') {
          payment.lifecycleStatus = mapped;
          payment.gatewayStatus = remote.status;
          await payment.save();
          updated++;
        }
      } catch (error) {
        console.warn('[youpi] expiry check failed', error.message);
      }
    }
  }
  return updated;
}

module.exports = { createOrder, getStatus, cancelOrder, processWebhook, expirePendingPayments, dto, enabled };
