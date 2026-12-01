const router = require('express').Router();
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { User, Otp, RefreshSession } = require('../models');
const config = require('../config');
const { maskPhone, randomDigits } = require('../utils');
const { fromPaise, valuePaise } = require('../money');
const { permissionsFor } = require('../permissions');
const { sendOtpViaProvider } = require('../services/otp.service');

const otpSchema = z.object({ phone: z.string().min(10, 'Enter a valid phone number') });
const verifySchema = z.object({
  phone: z.string().min(10),
  otp: z.string().length(6),
  name: z.string().min(2).optional(),
  vehicleNumber: z.string().optional(),
  vehicleType: z.string().optional(),
  role: z.enum(['driver', 'host']).optional(),
});

function sign(user) {
  return jwt.sign({ userId: user._id, role: user.role }, config.jwtSecret, { expiresIn: config.accessTokenTtl });
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function issueRefreshSession(user, req, family) {
  const raw = crypto.randomBytes(48).toString('base64url');
  const tokenHash = hashToken(raw);
  const sessionFamily = family || crypto.randomUUID();
  await RefreshSession.create({
    userId: user._id,
    tokenHash,
    family: sessionFamily,
    expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86400000),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    ip: req.ip,
  });
  return { refreshToken: raw, sessionFamily };
}

async function issueAuth(user, req) {
  const accessToken = sign(user);
  const { refreshToken } = await issueRefreshSession(user, req);
  return { token: accessToken, refreshToken, user: publicUser(user) };
}

async function sendOtp(req, res) {
  const parsed = otpSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const { phone } = parsed.data;
  const demoMode = config.otpProvider === 'mock';
  const otp = demoMode ? config.mockOtp : randomDigits(6);
  const otpHash = crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
  await Otp.deleteMany({ phone });
  await Otp.create({ phone, otp: otpHash, expiresAt: new Date(Date.now() + config.otpTtlMs), attempts: 0 });
  if (!demoMode) await sendOtpViaProvider(phone, otp);
  res.json({ ok: true, ...(demoMode ? { demoOtp: otp } : {}), expiresIn: Math.round(config.otpTtlMs / 1000) });
}

async function verifyOtp(req, res) {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const { phone, otp, name, vehicleNumber, vehicleType, role } = parsed.data;
  const record = await Otp.findOne({ phone });
  if (!record || record.expiresAt < new Date()) return res.status(400).json({ error: { code: 'INVALID_OTP', message: 'Invalid or expired OTP' } });
  if (record.attempts >= 5) {
    await Otp.deleteMany({ phone });
    return res.status(429).json({ error: { code: 'OTP_ATTEMPTS_EXCEEDED', message: 'Too many OTP attempts; request a new code' } });
  }
  const submittedHash = crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
  if (submittedHash !== record.otp) {
    record.attempts = (record.attempts || 0) + 1;
    await record.save();
    return res.status(400).json({ error: { code: 'INVALID_OTP', message: 'Invalid or expired OTP' } });
  }
  await Otp.deleteMany({ phone });
  let user = await User.findOne({ phone });
  if (user?.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'This account has been blocked' } });
  if (!user) {
    user = await User.create({
      name: name || `User ${phone.slice(-4)}`,
      phone,
      role: role || 'driver',
      vehicleNumber,
      vehicleType,
      isVerified: true,
    });
  } else if (name || vehicleNumber || vehicleType) {
    user.name = name || user.name;
    user.vehicleNumber = vehicleNumber || user.vehicleNumber;
    user.vehicleType = vehicleType || user.vehicleType;
    user.lastLoginAt = new Date();
    await user.save();
  }
  user.lastLoginAt = new Date();
  await user.save();
  res.json(await issueAuth(user, req));
}

async function googleMock(req, res) {
  const email = `${String(req.body.email || 'google').split('@')[0]}_${Date.now()}@demo.spoteearn`;
  const name = req.body.name || 'Google User';
  let user = await User.findOne({ email });
  if (!user) user = await User.create({ name, email, phone: randomDigits(10), role: 'driver', isVerified: true });
  if (user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'This account has been blocked' } });
  res.json(await issueAuth(user, req));
}

function publicUser(u) {
  return {
    _id: u._id, name: u.name, phone: u.phone, email: u.email, role: u.role,
    vehicleNumber: u.vehicleNumber, vehicleType: u.vehicleType,
    walletBalance: fromPaise(valuePaise(u, 'walletBalance')), rating: u.rating, reviewCount: u.reviewCount,
    isVerified: u.isVerified, badges: u.badges || [], blocked: u.blocked,
    permissions: permissionsFor(u),
    createdAt: u.createdAt,
  };
}

router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/google-mock', googleMock);

async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required' } });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(payload.userId).select('blocked role permissions');
    if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User no longer exists' } });
    if (user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'This account has been blocked' } });
    req.user = { ...payload, role: user.role, permissions: permissionsFor(user) };
    next();
  } catch (err) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session' } });
  }
}

router.post('/refresh', async (req, res) => {
  const parsed = z.object({ refreshToken: z.string().min(20) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Refresh token required' } });
  const tokenHash = hashToken(parsed.data.refreshToken);
  const session = await RefreshSession.findOne({ tokenHash });
  if (!session) return res.status(401).json({ error: { code: 'INVALID_REFRESH', message: 'Invalid session' } });
  if (session.revokedAt) {
    await RefreshSession.updateMany({ family: session.family, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
    return res.status(401).json({ error: { code: 'REFRESH_REUSED', message: 'Session reuse detected; login again' } });
  }
  if (session.expiresAt < new Date()) return res.status(401).json({ error: { code: 'REFRESH_EXPIRED', message: 'Session expired' } });
  const user = await User.findById(session.userId);
  if (!user || user.blocked) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Account unavailable' } });
  const nextRefresh = await issueRefreshSession(user, req, session.family);
  await RefreshSession.updateOne({ _id: session._id }, { $set: { revokedAt: new Date(), replacedBy: hashToken(nextRefresh.refreshToken) } });
  res.json({ token: sign(user), refreshToken: nextRefresh.refreshToken, user: publicUser(user) });
});

router.post('/logout', async (req, res) => {
  const refreshToken = req.body?.refreshToken;
  const session = refreshToken ? await RefreshSession.findOne({ tokenHash: hashToken(refreshToken) }) : null;
  if (req.body?.all && session) {
    await RefreshSession.updateMany({ userId: session.userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
  } else if (session) {
    await RefreshSession.updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } });
  }
  res.json({ ok: true });
});

router.get('/sessions', auth, async (req, res) => {
  const sessions = await RefreshSession.find({ userId: req.user.userId, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ sessions: sessions.map((session) => ({ _id: session._id, createdAt: session.createdAt, expiresAt: session.expiresAt, userAgent: session.userAgent, ip: session.ip })) });
});

router.delete('/sessions/:id', auth, async (req, res) => {
  await RefreshSession.updateOne({ _id: req.params.id, userId: req.user.userId }, { $set: { revokedAt: new Date() } });
  res.json({ ok: true });
});

router.get('/me', auth, async (req, res) => {
  const user = await User.findById(req.user.userId);
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  res.json(publicUser(user));
});

const profileSchema = z.object({
  name: z.string().min(2).optional(),
  vehicleNumber: z.string().optional(),
  vehicleType: z.enum(['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev']).optional(),
});

router.patch('/me', auth, async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const user = await User.findByIdAndUpdate(req.user.userId, parsed.data, { new: true });
  res.json(publicUser(user));
});

module.exports = { router, auth, sign, publicUser };
