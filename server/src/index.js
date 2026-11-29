require('express-async-errors');
require('dotenv').config();
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const mongoose = require('mongoose');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { connect, close } = require('./db');
const { closeRedis } = require('./redis');
const { User, Spot } = require('./models');
const { seed } = require('./seed');
const { init } = require('./realtime');
const { startJobs: startJobFn } = require('./jobs');
const authRoutes = require('./routes/auth').router;
const spotRoutes = require('./routes/spots').router;
const bookingRoutes = require('./routes/bookings').router;
const hostRoutes = require('./routes/host').router;
const adminRoutes = require('./routes/admin').router;
const guardRoutes = require('./routes/guard').router;
const paymentRoutes = require('./routes/payments').router;
const extrasRoutes = require('./routes/extras').router;
const uploadRoutes = require('./routes/uploads').router;
const geoRoutes = require('./routes/geo').router;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = config.clientOrigin.split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '12mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: true }));

app.use('/api', rateLimit({ windowMs: 60 * 1000, max: Number(process.env.API_RATE_LIMIT || 600), standardHeaders: true, legacyHeaders: false, skip: (req) => req.path === '/health' }));

const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: config.authLimitMax, standardHeaders: true, legacyHeaders: false });
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/spots', spotRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/host', hostRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/guard', guardRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api', geoRoutes);
app.use('/api', extrasRoutes);

app.get('/api/health', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const payload = {
    status: dbReady ? 'ok' : 'degraded',
    db: dbReady,
    memoryMode: !process.env.MONGODB_URI,
    seedMode: config.seedDemo,
    demoViewers: config.demoViewers,
  };
  res.status(dbReady ? 200 : 503).json(payload);
});

app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));

app.use((err, req, res, next) => {
  const status = err.status || (err.name === 'CastError' ? 400 : 500);
  if (res.headersSent) return next(err);
  const body = status >= 500
    ? { error: { code: 'SERVER_ERROR', message: 'Internal server error', requestId: req.id } }
    : { error: { code: err.code || (err.name === 'CastError' ? 'BAD_ID' : 'ERROR'), message: err.message || 'Request failed', requestId: req.id } };
  if (status >= 500) console.error(`[error] request=${req.id} ${err.stack || err.message}`);
  res.status(status).json(body);
});

let server;
async function start() {
  try {
    await connect();
    if (config.seedDemo && (await User.countDocuments()) === 0) {
      console.log('[seed] empty database, seeding demo data...');
      await seed();
    }
    console.log(`[server] env=${config.nodeEnv} db=${process.env.MONGODB_URI ? 'atlas' : 'memory'} jobs=${config.runJobs} seed=${config.seedDemo} cors=${config.clientOrigin}`);
    server = app.listen(config.port, () => console.log(`[server] listening on ${config.port}`));
    init(server);
    startJobFn();
  } catch (err) {
    console.error('[server] failed to start:', err);
    process.exit(1);
  }
}

async function shutdown() {
  try {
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
