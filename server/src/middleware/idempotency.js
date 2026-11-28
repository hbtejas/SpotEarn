const crypto = require('crypto');
const { IdempotencyKey } = require('../models');

function requestHash(body) {
  return crypto.createHash('sha256').update(JSON.stringify(body || {})).digest('hex');
}

function idempotency(scope, ttlHours = 24) {
  return async (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (!key || !req.user?.userId) return next();
    const userId = req.user.userId;
    const hash = requestHash(req.body);
    let record = await IdempotencyKey.findOne({ userId, scope, key });
    if (record) {
      if (record.requestHash && record.requestHash !== hash) return res.status(422).json({ error: { code: 'IDEMPOTENCY_MISMATCH', message: 'Idempotency key reused with different data' } });
      if (record.status === 'completed') return res.status(record.statusCode || 200).json(record.response);
      return res.status(409).json({ error: { code: 'IDEMPOTENCY_IN_PROGRESS', message: 'Request already in progress' } });
    }
    try {
      record = await IdempotencyKey.create({
        userId, scope, key, requestHash: hash, status: 'pending',
        expiresAt: new Date(Date.now() + ttlHours * 3600000),
      });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: { code: 'IDEMPOTENCY_IN_PROGRESS', message: 'Request already in progress' } });
      throw error;
    }
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      const statusCode = res.statusCode;
      const update = statusCode < 500
        ? IdempotencyKey.updateOne({ _id: record._id }, { $set: { status: 'completed', statusCode, response: body } })
        : IdempotencyKey.deleteOne({ _id: record._id });
      update.catch((error) => console.error('[idempotency] save failed', error.message));
      return originalJson(body);
    };
    next();
  };
}

module.exports = { idempotency };
