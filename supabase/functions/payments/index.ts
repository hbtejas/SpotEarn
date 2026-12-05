import { preflight, assertOrigin } from '../_shared/cors.ts';
import { json, error, handleError, parseJson } from '../_shared/response.ts';
import { env } from '../_shared/env.ts';
import { admin, userFromRequest, profileFor } from '../_shared/supabase.ts';

const encoder = new TextEncoder();

async function hmacHex(value: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i=0;i<left.length;i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

async function verifyRazorpayPayment(paymentId: string, orderId: string, expectedAmount: number) {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) throw Object.assign(new Error('Razorpay is not configured'), { status: 503, code: 'RAZORPAY_UNAVAILABLE' });
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${btoa(`${env.razorpayKeyId}:${env.razorpayKeySecret}`)}` },
    signal: AbortSignal.timeout(12000),
  });
  const providerPayment = await response.json();
  if (!response.ok) throw Object.assign(new Error('Unable to verify payment with Razorpay'), { status: 502, code: 'PROVIDER_VERIFY_FAILED' });
  if (providerPayment.order_id !== orderId || Number(providerPayment.amount) !== expectedAmount || providerPayment.currency !== 'INR' || providerPayment.status !== 'captured') {
    throw Object.assign(new Error('Razorpay payment is not captured or amount does not match'), { status: 409, code: 'PAYMENT_NOT_CAPTURED' });
  }
  return providerPayment;
}

function clientIp(req: Request) { return (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim(); }

async function enforceRate(req: Request, key: string, limit: number, seconds: number) {
  const { data, error } = await admin.rpc('consume_rate_limit', { p_key: key, p_limit: limit, p_window_seconds: seconds });
  if (error) throw error;
  if (data === false) throw Object.assign(new Error('Too many requests. Try again later.'), { status: 429, code: 'RATE_LIMIT' });
}

async function razorpayOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) throw Object.assign(new Error('Razorpay is not configured'), { status: 503, code: 'RAZORPAY_UNAVAILABLE' });
  const auth = btoa(`${env.razorpayKeyId}:${env.razorpayKeySecret}`);
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt: receipt.slice(0, 40), notes }),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data?.error?.description || 'Razorpay order failed'), { status: 502, code: 'RAZORPAY_ERROR' });
  return data;
}

async function createBookingOrder(req: Request) {
  const user = await userFromRequest(req);
  await enforceRate(req, `payment-create:${user.id}`, 10, 3600);
  await enforceRate(req, `payment-ip:${clientIp(req)}`, 100, 60);
  const body = await parseJson(req);
  const bookingId = String(body.bookingId || '');
  if (!bookingId) return error(req, 'Booking required', 400, 'BAD_REQUEST');
  const { data: booking, error: bookingError } = await admin.from('bookings').select('*').eq('id', bookingId).maybeSingle();
  if (bookingError) throw bookingError;
  if (!booking || booking.driver_id !== user.id) return error(req, 'Booking not found', 404, 'NOT_FOUND');
  if (booking.status !== 'hold' || new Date(booking.hold_expires_at) < new Date()) return error(req, 'Hold expired', 400, 'HOLD_EXPIRED');

  const { data: existing } = await admin.from('payments').select('*').eq('booking_id', bookingId).eq('purpose', 'booking').eq('provider', 'razorpay').in('status', ['created', 'pending', 'escrow', 'released']).maybeSingle();
  if (existing?.status === 'escrow' || existing?.status === 'released') return json(req, { alreadyPaid: true, bookingId });
  if (existing?.razorpay_order_id) return json(req, { orderId: existing.razorpay_order_id, amountPaise: existing.amount_paise, keyId: env.razorpayKeyId, paymentId: existing.id });

  const order = await razorpayOrder(booking.total_amount_paise, `bk_${booking.id}`, { bookingId: booking.id, userId: user.id, purpose: 'booking' });
  const { data: payment, error: insertError } = await admin.from('payments').insert({
    booking_id: booking.id,
    user_id: user.id,
    purpose: 'booking',
    provider: 'razorpay',
    razorpay_order_id: order.id,
    amount_paise: booking.total_amount_paise,
    expected_amount_paise: booking.total_amount_paise,
    status: 'created',
    idempotency_key: `booking:${booking.id}`,
    metadata: { receipt: order.receipt },
  }).select('*').single();
  if (insertError) throw insertError;
  return json(req, { orderId: order.id, amountPaise: booking.total_amount_paise, keyId: env.razorpayKeyId, paymentId: payment.id, bookingId: booking.id });
}

async function verifyBookingPayment(req: Request) {
  const user = await userFromRequest(req);
  await enforceRate(req, `payment-verify:${user.id}`, 30, 3600);
  const body = await parseJson(req);
  const orderId = String(body.razorpay_order_id || '');
  const paymentId = String(body.razorpay_payment_id || '');
  const signature = String(body.razorpay_signature || '');
  if (!orderId || !paymentId || !signature) return error(req, 'Payment verification fields missing', 400, 'BAD_REQUEST');
  const { data: payment } = await admin.from('payments').select('*').eq('razorpay_order_id', orderId).eq('user_id', user.id).maybeSingle();
  if (!payment) return error(req, 'Payment not found', 404, 'NOT_FOUND');
  const expected = await hmacHex(`${orderId}|${paymentId}`, env.razorpayKeySecret);
  if (!constantTimeEqual(expected, signature)) return error(req, 'Invalid payment signature', 401, 'INVALID_SIGNATURE');
  await verifyRazorpayPayment(paymentId, orderId, Number(payment.expected_amount_paise));
  const { error: updateError } = await admin.from('payments').update({ razorpay_payment_id: paymentId, signature_verified: true, status: 'escrow' }).eq('id', payment.id);
  if (updateError) throw updateError;
  if (payment.purpose === 'booking') {
    const { data: booking, error: rpcError } = await admin.rpc('confirm_booking_paid', { p_booking_id: payment.booking_id, p_payment_id: payment.id });
    if (rpcError) throw rpcError;
    return json(req, { ok: true, booking });
  }
  const { data: credited, error: creditError } = await admin.rpc('credit_wallet_topup', { p_payment_id: payment.id });
  if (creditError) throw creditError;
  return json(req, { ok: true, payment: credited });
}

async function createTopupOrder(req: Request) {
  const user = await userFromRequest(req);
  await enforceRate(req, `topup:${user.id}`, 10, 3600);
  const body = await parseJson(req);
  const amountPaise = Number(body.amountPaise);
  const idempotencyKey = String(req.headers.get('idempotency-key') || body.idempotencyKey || '').slice(0,120);
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 1000 || amountPaise > 10000000) return error(req, 'Top-up must be between Rs 10 and Rs 1,00,000', 400, 'BAD_AMOUNT');
  if (idempotencyKey) {
    const { data: existing } = await admin.from('payments').select('*').eq('user_id',user.id).eq('idempotency_key',idempotencyKey).maybeSingle();
    if (existing?.razorpay_order_id) return json(req,{orderId:existing.razorpay_order_id,amountPaise:existing.amount_paise,keyId:env.razorpayKeyId,paymentId:existing.id});
  }
  const order = await razorpayOrder(amountPaise, `topup_${Date.now()}`, { userId: user.id, purpose: 'wallet_topup' });
  const { data: payment, error: insertError } = await admin.from('payments').insert({
    user_id: user.id, purpose: 'wallet_topup', provider: 'razorpay', razorpay_order_id: order.id,
    amount_paise: amountPaise, expected_amount_paise: amountPaise, status: 'created', idempotency_key: idempotencyKey || `topup:${order.id}`,
  }).select('*').single();
  if (insertError) throw insertError;
  return json(req, { orderId: order.id, amountPaise, keyId: env.razorpayKeyId, paymentId: payment.id });
}

async function confirmMock(req: Request) {
  if (!env.demoMode) return error(req, 'Mock payment is disabled', 403, 'DEMO_DISABLED');
  const user = await userFromRequest(req);
  await enforceRate(req, `mock-payment:${user.id}`, 10, 3600);
  const body = await parseJson(req);
  const bookingId = String(body.bookingId || '');
  const { data: booking, error: bookingError } = await admin.from('bookings').select('id,driver_id').eq('id', bookingId).maybeSingle();
  if (bookingError) throw bookingError;
  if (!booking || booking.driver_id !== user.id) return error(req, 'Booking not found', 404, 'NOT_FOUND');
  const { data, error: rpcError } = await admin.rpc('confirm_booking_mock', { p_booking_id: bookingId });
  if (rpcError) throw rpcError;
  return json(req, { booking: data });
}

async function capabilities(req: Request) {
  return json(req, { razorpayConfigured: Boolean(env.razorpayKeyId && env.razorpayKeySecret), hookConfigured: Boolean(env.razorpayWebhookSecret), demoMode: env.demoMode });
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  try {
    assertOrigin(req);
    const action = new URL(req.url).pathname.split('/').filter(Boolean).pop();
    if (action === 'capabilities') return await capabilities(req);
    if (action === 'create-booking-order' && req.method === 'POST') return await createBookingOrder(req);
    if (action === 'verify-booking-payment' && req.method === 'POST') return await verifyBookingPayment(req);
    if (action === 'create-topup-order' && req.method === 'POST') return await createTopupOrder(req);
    if (action === 'confirm-mock' && req.method === 'POST') return await confirmMock(req);
    return error(req, 'Not found', 404, 'NOT_FOUND');
  } catch (err) {
    return handleError(req, err);
  }
});
