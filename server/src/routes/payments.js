const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { auth } = require('./auth');
const { Payment } = require('../models');
const config = require('../config');
const youpiService = require('../services/youpi.service');

const paymentLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
const webhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false });

router.get('/capabilities', (req, res) => {
  const mode = config.youpi.mock ? 'mock' : config.youpi.enabled ? 'live' : 'disabled';
  res.json({ youpi: { enabled: mode !== 'disabled', mode, mock: config.youpi.mock, currency: 'INR', method: 'UPI', webhookConfigured: Boolean(config.youpi.webhookSecret) } });
});

router.post('/youpi/orders', auth, paymentLimiter, async (req, res) => {
  const schema = z.object({
    bookingId: z.string().optional(),
    amount: z.coerce.number().positive().optional(),
    purpose: z.enum(['booking', 'wallet_topup']).default('booking'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  try {
    const order = await youpiService.createOrder(req.user.userId, parsed.data);
    res.status(201).json(order);
  } catch (error) {
    res.status(error.status || 500).json({ error: { code: error.code || 'YOUPI_ERROR', message: error.message } });
  }
});

router.get('/youpi/orders/:orderId', auth, async (req, res) => {
  try {
    res.json(await youpiService.getStatus(req.user.userId, req.params.orderId));
  } catch (error) {
    res.status(error.status || 500).json({ error: { code: error.code || 'YOUPI_ERROR', message: error.message } });
  }
});

router.post('/youpi/orders/:orderId/cancel', auth, async (req, res) => {
  try {
    res.json(await youpiService.cancelOrder(req.user.userId, req.params.orderId));
  } catch (error) {
    res.status(error.status || 500).json({ error: { code: error.code || 'YOUPI_ERROR', message: error.message } });
  }
});

router.post('/youpi/webhook', webhookLimiter, async (req, res) => {
  try {
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const result = await youpiService.processWebhook(rawBody, req.headers);
    res.status(200).json(result);
  } catch (error) {
    console.error('[youpi:webhook]', error.code || '', error.message);
    res.status(error.status || 500).json({ error: { code: error.code || 'WEBHOOK_ERROR', message: error.message } });
  }
});

router.get('/history', auth, async (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  const query = { userId: req.user.userId, ...(before && !isNaN(before) ? { createdAt: { $lt: before } } : {}) };
  const payments = await Payment.find(query).sort({ createdAt: -1 }).limit(limit);
  res.json({ payments: payments.map(youpiService.dto), nextCursor: payments.length === limit ? payments[payments.length - 1].createdAt : null });
});

router.get('/', auth, async (req, res) => {
  const payments = await Payment.find({ userId: req.user.userId }).sort({ createdAt: -1 }).limit(50);
  res.json({ payments });
});

module.exports = { router };
