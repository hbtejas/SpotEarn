const router = require('express').Router();
const { z } = require('zod');
const { auth } = require('./auth');
const push = require('../services/push.service');

const subscribeSchema = z.object({
  endpoint: z.string().url().min(20),
  keys: z.object({ p256dh: z.string().min(20), auth: z.string().min(10) }),
  device: z.string().max(80).optional(),
});

router.get('/capabilities', (req, res) => res.json(push.capabilities()));

router.post('/subscribe', auth, async (req, res) => {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid push subscription' } });
  const subscription = await push.subscribe(req.user.userId, parsed.data);
  res.json({ _id: subscription._id, endpoint: subscription.endpoint, device: subscription.device });
});

router.delete('/unsubscribe', auth, async (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  if (!endpoint) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Endpoint required' } });
  res.json(await push.unsubscribe(req.user.userId, endpoint));
});

module.exports = { router };
