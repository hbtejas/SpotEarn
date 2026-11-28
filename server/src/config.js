require('dotenv').config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const defaultJwtSecret = 'dev_secret_change_me';
const jwtSecret = process.env.JWT_SECRET || (isProduction ? '' : defaultJwtSecret);
const clientOrigin = process.env.CLIENT_ORIGIN || (isProduction ? '' : 'http://localhost:5173');

if (isProduction) {
  const problems = [];
  if (!process.env.MONGODB_URI || !/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI)) problems.push('MONGODB_URI (valid mongodb:// or mongodb+srv:// URL)');
  if (!jwtSecret || jwtSecret.length < 32 || jwtSecret === defaultJwtSecret) problems.push('JWT_SECRET (32+ random characters, not the dev default)');
  if (!clientOrigin || !/^https?:\/\//.test(clientOrigin)) problems.push('CLIENT_ORIGIN (deployed http(s) URL)');
  if (problems.length) {
    throw new Error(`[config] invalid production configuration: ${problems.join(', ')}`);
  }
}

module.exports = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT || 4000),
  jwtSecret,
  clientOrigin,
  runJobs: process.env.RUN_JOBS !== 'false',
  authLimitMax: Number(process.env.AUTH_LIMIT_MAX || 30),
  demoViewers: process.env.DEMO_VIEWERS !== 'false',
  seedDemo: isProduction ? process.env.SEED_DEMO === 'true' : process.env.SEED_DEMO !== 'false',
  otpTtlMs: Number(process.env.OTP_TTL_MS || 5 * 60 * 1000),
  holdMinutes: Number(process.env.HOLD_MINUTES || 5),
  lateCheckinMinutes: 30,
  overstayUnitMinutes: 30,
  overstayUnitRupees: 50,
  platformCommissionRate: 0.12,
  gstRate: 0.18,
  cancelFullRefundMinutes: 120,
  mockOtp: process.env.MOCK_OTP || '123456',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    uploadPreset: process.env.CLOUDINARY_UNSIGNED_PRESET || '',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
  },
};
