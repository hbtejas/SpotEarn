const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { User, Otp } = require('../models');
const config = require('../config');
const { maskPhone, randomDigits } = require('../utils');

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
  return jwt.sign({ userId: user._id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });
}

async function sendOtp(req, res) {
  const parsed = otpSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const { phone } = parsed.data;
  const otp = config.mockOtp;
  await Otp.deleteMany({ phone });
  await Otp.create({ phone, otp, expiresAt: new Date(Date.now() + config.otpTtlMs) });
  res.json({ ok: true, demoOtp: otp, expiresIn: Math.round(config.otpTtlMs / 1000) });
}

async function verifyOtp(req, res) {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const { phone, otp, name, vehicleNumber, vehicleType, role } = parsed.data;
  const record = await Otp.findOne({ phone, otp });
  if (!record || record.expiresAt < new Date()) return res.status(400).json({ error: { code: 'INVALID_OTP', message: 'Invalid or expired OTP' } });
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
  const token = sign(user);
  res.json({ token, user: publicUser(user) });
}

async function googleMock(req, res) {
  const email = `${String(req.body.email || 'google').split('@')[0]}_${Date.now()}@demo.spoteearn`;
  const name = req.body.name || 'Google User';
  let user = await User.findOne({ email });
  if (!user) user = await User.create({ name, email, phone: randomDigits(10), role: 'driver', isVerified: true });
  const token = sign(user);
  res.json({ token, user: publicUser(user) });
}

function publicUser(u) {
  return {
    _id: u._id, name: u.name, phone: u.phone, email: u.email, role: u.role,
    vehicleNumber: u.vehicleNumber, vehicleType: u.vehicleType,
    walletBalance: u.walletBalance, rating: u.rating, reviewCount: u.reviewCount,
    isVerified: u.isVerified, badges: u.badges || [], blocked: u.blocked,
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
    const user = await User.findById(payload.userId).select('blocked role');
    if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User no longer exists' } });
    if (user.blocked) return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'This account has been blocked' } });
    req.user = { ...payload, role: user.role };
    next();
  } catch (err) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session' } });
  }
}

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
