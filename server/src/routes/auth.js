const router = require('express').Router();
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { User, Otp, RefreshSession, AuthToken } = require('../models');
const config = require('../config');
const { maskPhone, randomDigits } = require('../utils');
const { fromPaise, valuePaise } = require('../money');
const { permissionsFor } = require('../permissions');
const { sendOtpViaProvider } = require('../services/otp.service');
const { hashPassword, verifyPassword, normalizeEmail } = require('../services/password.service');
const emailService = require('../services/email.service');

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

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function setRefreshCookie(res, token) {
  res.cookie('spotearn_refresh', token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    maxAge: config.refreshTokenTtlDays * 86400000,
    path: '/api/auth',
  });
}

function clearRefreshCookie(res) {
  res.clearCookie('spotearn_refresh', { path: '/api/auth' });
}

function captureToken(token) {
  return config.email.provider === 'capture' && !config.isProduction ? { devToken: token } : {};
}

async function createEmailToken(user, type, ttlMs, req) {
  await AuthToken.deleteMany({ userId: user._id, type, usedAt: { $exists: false } });
  const raw = crypto.randomBytes(32).toString('base64url');
  await AuthToken.create({
    userId: user._id,
    type,
    tokenHash: hashToken(raw),
    expiresAt: new Date(Date.now() + ttlMs),
    requestedIp: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
  });
  return raw;
}

async function consumeEmailToken(raw, type) {
  const token = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(raw), type, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { new: true }
  );
  return token;
}

function passwordSchema() {
  return z.string().min(config.password.minLength, `Password must be at least ${config.password.minLength} characters`).max(128).regex(/[A-Za-z]/, 'Password must include a letter').regex(/[0-9]/, 'Password must include a number');
}

async function revokeUserSessions(userId) {
  await RefreshSession.updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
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

async function issueAuth(user, req, res) {
  const accessToken = sign(user);
  const { refreshToken } = await issueRefreshSession(user, req);
  setRefreshCookie(res, refreshToken);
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
  res.json(await issueAuth(user, req, res));
}

async function googleMock(req, res) {
  const email = `${String(req.body.email || 'google').split('@')[0]}_${Date.now()}@demo.spoteearn`;
  const name = req.body.name || 'Google User';
  let user = await User.findOne({ email });
  if (!user) user = await User.create({ name, email, phone: randomDigits(10), role: 'driver', isVerified: true });
  if (user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'This account has been blocked' } });
  res.json(await issueAuth(user, req, res));
}

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: passwordSchema(),
  phone: z.string().regex(/^\d{10,15}$/, 'Enter a valid phone number'),
  role: z.enum(['driver', 'host']).optional(),
  vehicleNumber: z.string().max(20).optional(),
  vehicleType: z.enum(['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev']).optional(),
});

async function passwordRegister(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const email = normalizeEmail(parsed.data.email);
  const phone = parsed.data.phone.replace(/\s+/g, '');
  const existing = await User.findOne({ $or: [{ email }, { phone }] });
  if (existing) return res.status(409).json({ error: { code: 'ACCOUNT_EXISTS', message: 'An account already exists for this email or phone' } });
  let user;
  try {
    user = await User.create({
      name: parsed.data.name,
      email,
      phone,
      role: parsed.data.role || 'driver',
      vehicleNumber: parsed.data.vehicleNumber,
      vehicleType: parsed.data.vehicleType,
      passwordHash: await hashPassword(parsed.data.password),
      passwordChangedAt: new Date(),
      isVerified: false,
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: { code: 'ACCOUNT_EXISTS', message: 'An account already exists for this email or phone' } });
    throw error;
  }
  const token = await createEmailToken(user, 'email_verify', config.email.verificationTtlMs, req);
  try {
    await emailService.sendVerification({ to: email, name: user.name, token });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    return res.status(503).json({ error: { code: 'EMAIL_UNAVAILABLE', message: 'Email verification is temporarily unavailable' } });
  }
  res.status(201).json({ ok: true, verificationRequired: true, expiresIn: Math.round(config.email.verificationTtlMs / 1000), ...captureToken(token) });
}

async function emailVerify(req, res) {
  const parsed = z.object({ token: z.string().min(20) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Verification token required' } });
  const token = await consumeEmailToken(parsed.data.token, 'email_verify');
  if (!token) return res.status(400).json({ error: { code: 'INVALID_TOKEN', message: 'Invalid or expired verification link' } });
  const user = await User.findById(token.userId);
  if (!user || user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'Account unavailable' } });
  user.emailVerifiedAt = user.emailVerifiedAt || new Date();
  user.isVerified = true;
  user.lastLoginAt = new Date();
  await user.save();
  res.json(await issueAuth(user, req, res));
}

async function emailResend(req, res) {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid email required' } });
  const email = normalizeEmail(parsed.data.email);
  const user = await User.findOne({ email, passwordHash: { $exists: true }, emailVerifiedAt: { $exists: false } });
  if (user) {
    const token = await createEmailToken(user, 'email_verify', config.email.verificationTtlMs, req);
    try { await emailService.sendVerification({ to: email, name: user.name, token }); } catch { /* generic response */ }
    return res.json({ ok: true, ...captureToken(token) });
  }
  res.json({ ok: true });
}

async function passwordLogin(req, res) {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1).max(128) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Email and password are required' } });
  const email = normalizeEmail(parsed.data.email);
  const user = await User.findOne({ email });
  if (!user || !user.passwordHash) return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
  if (user.lockedUntil && user.lockedUntil > new Date()) return res.status(429).json({ error: { code: 'ACCOUNT_LOCKED', message: 'Too many attempts; try again later' } });
  if (user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'This account has been blocked' } });
  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    user.failedPasswordAttempts = (user.failedPasswordAttempts || 0) + 1;
    if (user.failedPasswordAttempts >= config.password.maxAttempts) user.lockedUntil = new Date(Date.now() + config.password.lockMs);
    await user.save();
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
  }
  if (!user.emailVerifiedAt) return res.status(403).json({ error: { code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email before signing in' } });
  user.failedPasswordAttempts = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  res.json(await issueAuth(user, req, res));
}

async function passwordForgot(req, res) {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid email required' } });
  const email = normalizeEmail(parsed.data.email);
  const user = await User.findOne({ email, passwordHash: { $exists: true } });
  let devToken;
  if (user) {
    const token = await createEmailToken(user, 'password_reset', config.email.resetTtlMs, req);
    devToken = captureToken(token).devToken;
    try { await emailService.sendPasswordReset({ to: email, name: user.name, token }); } catch { /* generic response */ }
  }
  res.json({ ok: true, ...(devToken ? { devToken } : {}) });
}

async function passwordReset(req, res) {
  const parsed = z.object({ token: z.string().min(20), password: passwordSchema() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const token = await consumeEmailToken(parsed.data.token, 'password_reset');
  if (!token) return res.status(400).json({ error: { code: 'INVALID_TOKEN', message: 'Invalid or expired reset link' } });
  const user = await User.findById(token.userId);
  if (!user || user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'Account unavailable' } });
  user.passwordHash = await hashPassword(parsed.data.password);
  user.passwordChangedAt = new Date();
  user.passwordVersion = (user.passwordVersion || 0) + 1;
  user.failedPasswordAttempts = 0;
  user.lockedUntil = undefined;
  user.emailVerifiedAt = user.emailVerifiedAt || new Date();
  user.isVerified = true;
  await user.save();
  await revokeUserSessions(user._id);
  res.json({ ok: true });
}

async function passwordChange(req, res) {
  const parsed = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const user = await User.findById(req.user.userId);
  if (!user?.passwordHash) return res.status(400).json({ error: { code: 'PASSWORD_NOT_SET', message: 'No password is set for this account' } });
  if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect' } });
  user.passwordHash = await hashPassword(parsed.data.newPassword);
  user.passwordChangedAt = new Date();
  user.passwordVersion = (user.passwordVersion || 0) + 1;
  await user.save();
  await revokeUserSessions(user._id);
  res.json({ ok: true });
}


function publicUser(u) {
  return {
    _id: u._id, name: u.name, phone: u.phone, email: u.email, role: u.role,
    vehicleNumber: u.vehicleNumber, vehicleType: u.vehicleType,
    walletBalance: fromPaise(valuePaise(u, 'walletBalance')), rating: u.rating, reviewCount: u.reviewCount,
    emailVerified: Boolean(u.emailVerifiedAt), isVerified: u.isVerified, badges: u.badges || [], blocked: u.blocked,
    permissions: permissionsFor(u),
    createdAt: u.createdAt,
  };
}

router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/google-mock', googleMock);
router.post('/password/register', passwordRegister);
router.post('/password/login', passwordLogin);
router.post('/password/forgot', passwordForgot);
router.post('/password/reset', passwordReset);
router.post('/password/change', auth, passwordChange);
router.post('/email/verify', emailVerify);
router.post('/email/resend', emailResend);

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
  const refreshToken = req.body?.refreshToken || readCookie(req, 'spotearn_refresh');
  if (!refreshToken) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Refresh token required' } });
  const tokenHash = hashToken(refreshToken);
  const session = await RefreshSession.findOne({ tokenHash });
  if (!session) { clearRefreshCookie(res); return res.status(401).json({ error: { code: 'INVALID_REFRESH', message: 'Invalid session' } }); }
  if (session.revokedAt) {
    await RefreshSession.updateMany({ family: session.family, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
    clearRefreshCookie(res);
    return res.status(401).json({ error: { code: 'REFRESH_REUSED', message: 'Session reuse detected; login again' } });
  }
  if (session.expiresAt < new Date()) { clearRefreshCookie(res); return res.status(401).json({ error: { code: 'REFRESH_EXPIRED', message: 'Session expired' } }); }
  const user = await User.findById(session.userId);
  if (!user || user.blocked) { clearRefreshCookie(res); return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Account unavailable' } }); }
  const nextRefresh = await issueRefreshSession(user, req, session.family);
  await RefreshSession.updateOne({ _id: session._id }, { $set: { revokedAt: new Date(), replacedBy: hashToken(nextRefresh.refreshToken) } });
  setRefreshCookie(res, nextRefresh.refreshToken);
  res.json({ token: sign(user), refreshToken: nextRefresh.refreshToken, user: publicUser(user) });
});

router.post('/logout', async (req, res) => {
  const refreshToken = req.body?.refreshToken || readCookie(req, 'spotearn_refresh');
  const session = refreshToken ? await RefreshSession.findOne({ tokenHash: hashToken(refreshToken) }) : null;
  if (req.body?.all && session) {
    await RefreshSession.updateMany({ userId: session.userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
  } else if (session) {
    await RefreshSession.updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } });
  }
  clearRefreshCookie(res);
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
