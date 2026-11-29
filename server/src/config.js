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
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || (isProduction ? '15m' : '7d'),
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  redisUrl: process.env.REDIS_URL || '',
  clientOrigin,
  runJobs: process.env.RUN_JOBS !== 'false',
  authLimitMax: Number(process.env.AUTH_LIMIT_MAX || 30),
  demoViewers: process.env.DEMO_VIEWERS !== 'false',
  seedDemo: isProduction ? process.env.SEED_DEMO === 'true' : process.env.SEED_DEMO !== 'false',
  otpProvider: process.env.OTP_PROVIDER || 'mock',
  msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID || '',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioFrom: process.env.TWILIO_FROM || '',
  webPush: {
    publicKey: process.env.WEB_PUSH_PUBLIC_KEY || '',
    privateKey: process.env.WEB_PUSH_PRIVATE_KEY || '',
  },
  sentryDsn: process.env.SENTRY_DSN || '',
  otelEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '',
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
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    uploadPreset: process.env.CLOUDINARY_UNSIGNED_PRESET || '',
  },
  youpi: {
    enabled: process.env.YOUPI_ENABLED === 'true',
    mock: process.env.YOUPI_MOCK === 'true' || process.env.NODE_ENV === 'test',
    apiUrl: process.env.YOUPI_API_URL || 'http://localhost:6100',
    checkoutUrl: process.env.YOUPI_CHECKOUT_URL || 'http://localhost:7000',
    merchantId: process.env.YOUPI_MERCHANT_ID || '',
    merchantKey: process.env.YOUPI_MERCHANT_KEY || '',
    webhookSecret: process.env.YOUPI_WEBHOOK_SECRET || '',
    webhookToleranceMs: Number(process.env.YOUPI_WEBHOOK_TOLERANCE_MS || 2 * 60 * 60 * 1000),
    timeoutMs: Number(process.env.YOUPI_TIMEOUT_MS || 15000),
    topupMin: Number(process.env.YOUPI_TOPUP_MIN || 10),
    topupMax: Number(process.env.YOUPI_TOPUP_MAX || 100000),
  },
};
