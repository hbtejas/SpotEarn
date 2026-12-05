require('express-async-errors');
require('dotenv').config();
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const mongoose = require('mongoose');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { connect, close, transactionsSupported } = require('./db');
const { closeRedis } = require('./redis');
const { sanitizeRequest } = require('./middleware/sanitize');
const { log, requestLogger, captureError, initObservability, snapshot } = require('./logging');
const { User, Spot } = require('./models');
const { seed } = require('./seed');
const { init } = require('./realtime');
const { startJobs: startJobFn, closeQueue } = require('./jobs');
const authRoutes = require('./routes/auth').router;
const spotRoutes = require('./routes/spots').router;
const bookingRoutes = require('./routes/bookings').router;
const hostRoutes = require('./routes/host').router;
const adminRoutes = require('./routes/admin').router;
const adminAuthRoutes = require('./routes/adminAuth').router;
const guardRoutes = require('./routes/guard').router;
const paymentRoutes = require('./routes/payments').router;
const extrasRoutes = require('./routes/extras').router;
const uploadRoutes = require('./routes/uploads').router;
const geoRoutes = require('./routes/geo').router;
const favoriteRoutes = require('./routes/favorites').router;
const savedSearchRoutes = require('./routes/savedSearches').router;
const pushRoutes = require('./routes/push').router;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});
app.use(requestLogger);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = config.clientOrigin.split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '12mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: true }));
app.use(sanitizeRequest);

app.use('/api', rateLimit({ windowMs: 60 * 1000, max: Number(process.env.API_RATE_LIMIT || 600), standardHeaders: true, legacyHeaders: false, skip: (req) => req.path === '/health' }));

const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: config.authLimitMax, standardHeaders: true, legacyHeaders: false });
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/spots', spotRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/host', hostRoutes);
app.use('/api/admin/auth', adminAuthRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/guard', guardRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/saved-searches', savedSearchRoutes);
app.use('/api/push', pushRoutes);
app.use('/api', geoRoutes);
app.use('/api', extrasRoutes);

app.get('/api/health', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const canTransact = transactionsSupported();
  const ready = dbReady && canTransact;
  const payload = {
    status: ready ? 'ok' : 'degraded',
    db: dbReady,
    transactions: canTransact,
    memoryMode: !process.env.MONGODB_URI,
    seedMode: config.seedDemo,
    demoViewers: config.demoViewers,
    paymentMode: config.youpi.mock ? 'mock' : config.youpi.enabled ? 'live' : 'disabled',
    otpMode: config.otpProvider,
    adminAuthMode: config.adminAuth.mode,
    pushEnabled: Boolean(config.webPush.publicKey && config.webPush.privateKey),
    queueMode: config.useQueue ? 'bullmq' : 'cron',
    metrics: snapshot(),
  };
  res.status(ready ? 200 : 503).json(payload);
});

app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));

app.use((err, req, res, next) => {
  const status = err.status || (err.name === 'CastError' ? 400 : 500);
  if (res.headersSent) return next(err);
  const body = status >= 500
    ? { error: { code: 'SERVER_ERROR', message: 'Internal server error', requestId: req.id } }
    : { error: { code: err.code || (err.name === 'CastError' ? 'BAD_ID' : 'ERROR'), message: err.message || 'Request failed', requestId: req.id } };
  if (status >= 500) captureError(err, req);
  res.status(status).json(body);
});

let server;
async function start() {
  try {
    initObservability();
    await connect();
    if (config.seedDemo && (await User.countDocuments()) === 0) {
      log('info', 'seed.start', { reason: 'empty database' });
      await seed();
    }
    const jobMode = await startJobFn();
    log('info', 'server.started', { env: config.nodeEnv, db: process.env.MONGODB_URI ? 'atlas' : 'memory', jobs: jobMode, seed: config.seedDemo, cors: config.clientOrigin });
    server = app.listen(config.port, () => log('info', 'server.listening', { port: config.port }));
    init(server);
  } catch (err) {
    console.error('[server] failed to start:', err);
    process.exit(1);
  }
}

async function shutdown() {
  try {
    await closeQueue();
    await close();
    await closeRedis();
    server?.close();
  } catch (err) {
    console.error('[server] shutdown error', err);
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

if (require.main === module) start();

module.exports = { app, start, close };
