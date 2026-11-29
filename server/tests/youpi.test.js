const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const { setup, reset, close, makeUser, makeSpot, tokenFor, futureRange, config } = require('./helpers');
const { app } = require('../src/index');
const { Payment, Booking, User } = require('../src/models');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

function auth(token) { return { Authorization: `Bearer ${token}` }; }

async function makeBooking() {
  const driver = await makeUser({ walletBalance: 1000 });
  const host = await makeUser({ role: 'host' });
  const spot = await makeSpot(host);
  const hold = await request(app).post('/api/bookings/hold').set(auth(tokenFor(driver))).send({ spotId: String(spot._id), ...futureRange(2), type: 'hourly' });
  assert.equal(hold.status, 200);
  const order = await request(app).post('/api/payments/youpi/orders').set(auth(tokenFor(driver))).send({ bookingId: hold.body.booking._id, purpose: 'booking' });
  assert.equal(order.status, 201);
  return { driver, host, spot, booking: hold.body.booking, order: order.body };
}

function sendWebhook(payload, { signature, deliveryId = crypto.randomUUID(), timestamp = Date.now() } = {}) {
  const raw = JSON.stringify(payload);
  const sig = signature || `sha256=${crypto.createHmac('sha256', config.youpi.webhookSecret).update(`${timestamp}.${raw}`).digest('hex')}`;
  return request(app)
    .post('/api/payments/youpi/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Gateway-Delivery-Id', deliveryId)
    .set('X-Gateway-Timestamp', String(timestamp))
    .set('X-Gateway-Signature-V2', sig)
    .send(raw);
}

function payloadFor(order, event, extra = {}) {
  return {
    event,
    paymentId: order.gatewayPaymentId,
    orderId: order.orderId,
    amount: String(order.amount.toFixed(2)),
    amountPaise: Math.round(order.amount * 100),
    currency: 'INR',
    method: 'UPI',
    utr: extra.utr || '123456789012',
    settlementState: event === 'RECONCILED' ? 'RECONCILED' : 'NOT_RECONCILED',
    verificationLevel: 2,
    ...extra,
  };
}

test('YouPI order creation uses server-side booking amount and requires auth', async () => {
  const { driver, booking, order } = await makeBooking();
  assert.ok(order.orderId.startsWith('SPOT-'));
  assert.equal(order.amount, booking.totalAmount);
  assert.equal(order.status, 'PENDING');
  const unauth = await request(app).post('/api/payments/youpi/orders').send({ bookingId: booking._id });
  assert.equal(unauth.status, 401);
  const status = await request(app).get(`/api/payments/youpi/orders/${order.orderId}`).set(auth(tokenFor(driver)));
  assert.equal(status.status, 200);
  assert.equal(status.body.orderId, order.orderId);
});

test('observed webhook does not confirm or credit; reconciled webhook fulfills exactly once', async () => {
  const { driver, booking, order } = await makeBooking();
  const observed = await sendWebhook(payloadFor(order, 'OBSERVED_SUCCESS'), { deliveryId: 'delivery-observed' });
  assert.equal(observed.status, 200);
  const afterObserved = await Payment.findOne({ gatewayOrderId: order.orderId });
  assert.equal(afterObserved.lifecycleStatus, 'OBSERVED');
  assert.equal((await Booking.findById(booking._id)).status, 'hold');

  const reconciled = await sendWebhook(payloadFor(order, 'RECONCILED'), { deliveryId: 'delivery-reconciled' });
  assert.equal(reconciled.status, 200);
  const payment = await Payment.findOne({ gatewayOrderId: order.orderId });
  assert.equal(payment.lifecycleStatus, 'RECONCILED');
  assert.equal(payment.status, 'escrow');
  assert.equal(payment.utr, '123456789012');
  const confirmed = await Booking.findById(booking._id);
  assert.equal(confirmed.status, 'confirmed');
  assert.ok(confirmed.qrToken);
  assert.equal(confirmed.gateOtp.length, 4);

  const duplicate = await sendWebhook(payloadFor(order, 'RECONCILED'), { deliveryId: 'delivery-reconciled' });
  assert.equal(duplicate.status, 200);
  assert.equal((await Payment.countDocuments({ gatewayOrderId: order.orderId })), 1);
});

test('invalid signatures and incorrect amounts are rejected without fulfillment', async () => {
  const { order } = await makeBooking();
  const badSig = await sendWebhook(payloadFor(order, 'RECONCILED'), { signature: 'sha256=' + '0'.repeat(64) });
  assert.equal(badSig.status, 401);
  const badAmount = await sendWebhook(payloadFor(order, 'RECONCILED', { amount: '1.00', amountPaise: 100 }));
  assert.equal(badAmount.status, 409);
  assert.notEqual((await Payment.findOne({ gatewayOrderId: order.orderId })).lifecycleStatus, 'RECONCILED');
});

test('wallet top-up is credited exactly once from a reconciled webhook', async () => {
  const driver = await makeUser({ walletBalance: 100 });
  const orderRes = await request(app).post('/api/payments/youpi/orders').set(auth(tokenFor(driver))).send({ amount: 250, purpose: 'wallet_topup' });
  assert.equal(orderRes.status, 201);
  const order = orderRes.body;
  const first = await sendWebhook(payloadFor(order, 'RECONCILED', { utr: '999888777666' }), { deliveryId: 'wallet-delivery-1' });
  assert.equal(first.status, 200);
  const second = await sendWebhook(payloadFor(order, 'RECONCILED', { utr: '999888777666' }), { deliveryId: 'wallet-delivery-2' });
  assert.equal(second.status, 200);
  const user = await User.findById(driver._id);
  assert.equal(user.walletBalance, 350);
});

test('duplicate UTR across different payments is rejected', async () => {
  const first = await makeBooking();
  const second = await makeBooking();
  const firstResult = await sendWebhook(payloadFor(first.order, 'RECONCILED', { utr: '777777777777' }), { deliveryId: 'utr-first' });
  assert.equal(firstResult.status, 200);
  const secondResult = await sendWebhook(payloadFor(second.order, 'RECONCILED', { utr: '777777777777' }), { deliveryId: 'utr-second' });
  assert.equal(secondResult.status, 409);
  assert.equal(secondResult.body.error.code, 'DUPLICATE_UTR');
  assert.notEqual((await Payment.findOne({ gatewayOrderId: second.order.orderId })).lifecycleStatus, 'RECONCILED');
});

test('concurrent duplicate webhook deliveries credit a wallet once', async () => {
  const driver = await makeUser({ walletBalance: 0 });
  const orderRes = await request(app).post('/api/payments/youpi/orders').set(auth(tokenFor(driver))).send({ amount: 300, purpose: 'wallet_topup' });
  assert.equal(orderRes.status, 201);
  const payload = payloadFor(orderRes.body, 'RECONCILED', { utr: '555555555555' });
  const [one, two] = await Promise.all([
    sendWebhook(payload, { deliveryId: 'concurrent-delivery' }),
    sendWebhook(payload, { deliveryId: 'concurrent-delivery' }),
  ]);
  assert.equal(one.status, 200);
  assert.equal(two.status, 200);
  assert.equal((await User.findById(driver._id)).walletBalance, 300);
});

test('cancelled sessions do not fulfill and late settlement is recorded for review', async () => {
  const { driver, booking, order } = await makeBooking();
  const cancelled = await request(app).post(`/api/payments/youpi/orders/${order.orderId}/cancel`).set(auth(tokenFor(driver)));
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, 'CANCELLED');
  const late = await sendWebhook(payloadFor(order, 'RECONCILED'), { deliveryId: 'late-delivery' });
  assert.equal(late.status, 200);
  const payment = await Payment.findOne({ gatewayOrderId: order.orderId });
  assert.equal(payment.lifecycleStatus, 'RECONCILED');
  assert.equal(payment.status, 'due');
  assert.equal((await Booking.findById(booking._id)).status, 'hold');
});
