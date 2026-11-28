const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const { Payment } = require('../models');
const config = require('../config');

let razorpay = null;
if (config.razorpay.keyId && config.razorpay.keySecret) {
  try {
    razorpay = require('razorpay')({ key_id: config.razorpay.keyId, key_secret: config.razorpay.keySecret });
  } catch (err) {
    console.warn('[razorpay] SDK unavailable, using mock flow');
  }
}

router.post('/mock-pay', auth, async (req, res) => {
  const schema = z.object({ bookingId: z.string().optional(), amount: z.number().positive().optional(), method: z.enum(['upi', 'card', 'wallet']).default('upi') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid payment request' } });
  const payment = await Payment.create({ userId: req.user.userId, bookingId: parsed.data.bookingId || null, method: parsed.data.method, amount: parsed.data.amount || 0, status: 'released', meta: { simulate: true } });
  if (parsed.data.amount) await User.findByIdAndUpdate(req.user.userId, { $inc: { walletBalance: parsed.data.amount } });
  res.json({ payment, simulated: true });
});

router.post('/create-order', auth, async (req, res) => {
  if (!razorpay) return res.status(400).json({ error: { code: 'RAZORPAY_DISABLED', message: 'Razorpay keys not configured' } });
  const schema = z.object({ amount: z.number().positive(), bookingId: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Amount required' } });
  const order = await razorpay.orders.create({ amount: Math.round(parsed.data.amount * 100), currency: 'INR', receipt: `rcpt_${Date.now()}` });
  res.json({ orderId: order.id, keyId: config.razorpay.keyId, amount: order.amount, currency: order.currency });
});

router.post('/verify', auth, async (req, res) => {
  if (!razorpay) return res.status(400).json({ error: { code: 'RAZORPAY_DISABLED', message: 'Razorpay keys not configured' } });
  const schema = z.object({ bookingId: z.string(), razorpayOrderId: z.string(), razorpayPaymentId: z.string(), razorpaySignature: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing verification fields' } });
  const expected = require('crypto').createHmac('sha256', config.razorpay.keySecret).update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`).digest('hex');
  if (expected !== parsed.data.razorpaySignature) return res.status(400).json({ error: { code: 'BAD_SIGNATURE', message: 'Invalid signature' } });
  const payment = await Payment.findOneAndUpdate({ bookingId: parsed.data.bookingId }, { $set: { status: 'escrow', providerOrderId: parsed.data.razorpayOrderId, providerPaymentId: parsed.data.razorpayPaymentId } }, { new: true });
  res.json({ payment });
});

router.get('/', auth, async (req, res) => {
  const payments = await Payment.find({ userId: req.user.userId }).sort({ createdAt: -1 }).limit(50);
  res.json({ payments });
});

module.exports = { router };
