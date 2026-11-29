const router = require('express').Router();
const crypto = require('crypto');
const { auth } = require('./auth');
const config = require('../config');

router.post('/sign', auth, async (req, res) => {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({ error: { code: 'UPLOADS_DISABLED', message: 'Image upload service is not configured' } });
  }
  const requestedFolder = String(req.body?.folder || 'parking').replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 80);
  const folder = `spotearn/${req.user.userId}/${requestedFolder || 'parking'}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest('hex');
  res.json({ cloudName, apiKey, timestamp, folder, signature });
});

module.exports = { router };
