require('dotenv').config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const defaultJwtSecret = 'dev_secret_change_me';
const jwtSecret = process.env.JWT_SECRET || (isProduction ? '' : defaultJwtSecret);
const clientOrigin = process.env.CLIENT_ORIGIN || (isProduction ? '' : 'http://localhost:5173');
const otpProvider = process.env.OTP_PROVIDER || 'mock';
const youpiMock = process.env.YOUPI_MOCK === 'true' || process.env.NODE_ENV === 'test';
const adminAuthMode = process.env.ADMIN_AUTH_MODE || 'legacy';
const queueMode = process.env.QUEUE_MODE || 'auto';
const redisUrl = process.env.REDIS_URL || '';
const allowMockOtp = process.env.ALLOW_MOCK_OTP === 'true';
const allowMockPayments = process.env.ALLOW_MOCK_PAYMENTS === 'true';
const allowLegacyAdminAuth = process.env.ALLOW_LEGACY_ADMIN_AUTH === 'true';
const emailProvider = process.env.EMAIL_PROVIDER || (isProduction ? 'smtp' : 'capture');

if (isProduction) {
  const problems = [];
  if (!process.env.MONGODB_URI || !/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI)) problems.push('MONGODB_URI (valid mongodb:// or mongodb+srv:// URL)');
  if (!jwtSecret || jwtSecret.length < 32 || jwtSecret === defaultJwtSecret) problems.push('JWT_SECRET (32+ random characters, not the dev default)');
  if (!clientOrigin || !/^https?:\/\//.test(clientOrigin)) problems.push('CLIENT_ORIGIN (deployed http(s) URL)');
  if (otpProvider === 'mock' && !allowMockOtp) problems.push('OTP_PROVIDER=msg91|twilio (or ALLOW_MOCK_OTP=true for a demo)');
  if (youpiMock && !allowMockPayments) problems.push('YOUPI_MOCK=false (or ALLOW_MOCK_PAYMENTS=true for a demo)');
  if (adminAuthMode !== 'oidc' && !allowLegacyAdminAuth) problems.push('ADMIN_AUTH_MODE=oidc (or ALLOW_LEGACY_ADMIN_AUTH=true for a demo)');
  if (emailProvider !== 'smtp') problems.push('EMAIL_PROVIDER=smtp for password verification/reset mail');
  if (emailProvider === 'smtp' && (!process.env.SMTP_HOST || !process.env.SMTP_FROM)) problems.push('SMTP_HOST and SMTP_FROM');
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
  redisUrl,
  queueMode,
  useQueue: Boolean(redisUrl && queueMode !== 'cron'),
  clientOrigin,
  runJobs: process.env.RUN_JOBS !== 'false',
  authLimitMax: Number(process.env.AUTH_LIMIT_MAX || 30),
  demoViewers: process.env.DEMO_VIEWERS !== 'false',
  seedDemo: isProduction ? process.env.SEED_DEMO === 'true' : process.env.SEED_DEMO !== 'false',
  otpProvider,
  allowMockOtp,
  allowMockPayments,
  allowLegacyAdminAuth,
  email: {
    provider: emailProvider,
    from: process.env.SMTP_FROM || 'SpotEarn <no-reply@spotearn.local>',
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },
    verificationTtlMs: Number(process.env.EMAIL_VERIFICATION_TTL_MS || 24 * 60 * 60 * 1000),
    resetTtlMs: Number(process.env.PASSWORD_RESET_TTL_MS || 30 * 60 * 1000),
  },
  password: {
    minLength: Number(process.env.PASSWORD_MIN_LENGTH || 8),
    maxAttempts: Number(process.env.PASSWORD_MAX_ATTEMPTS || 5),
    lockMs: Number(process.env.PASSWORD_LOCK_MS || 15 * 60 * 1000),
  },
  adminAuth: {
    mode: adminAuthMode,
    issuer: process.env.OIDC_ISSUER || '',
    audience: process.env.OIDC_AUDIENCE || '',
    jwksUri: process.env.OIDC_JWKS_URI || '',
    clientId: process.env.OIDC_CLIENT_ID || '',
    clientSecret: process.env.OIDC_CLIENT_SECRET || '',
    redirectUri: process.env.ADMIN_REDIRECT_URI || '',
    sessionSecret: process.env.ADMIN_SESSION_SECRET || '',
    groupsClaim: process.env.OIDC_GROUPS_CLAIM || 'cognito:groups',
    requiredAmr: process.env.OIDC_REQUIRED_AMR || 'mfa',
  },
  payoutProvider: process.env.PAYOUT_PROVIDER || 'manual',
  payoutMinPaise: Number(process.env.PAYOUT_MIN_PAISE || 10000),
  msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID || '',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioFrom: process.env.TWILIO_FROM || '',
  webPush: {
    publicKey: process.env.NODE_ENV === 'test' ? '' : (process.env.WEB_PUSH_PUBLIC_KEY || ''),
    privateKey: process.env.NODE_ENV === 'test' ? '' : (process.env.WEB_PUSH_PRIVATE_KEY || ''),
    subject: process.env.WEB_PUSH_SUBJECT || 'mailto:admin@spotearn.local',
  },
  sentryDsn: process.env.SENTRY_DSN || '',
  otelEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '',
  otpTtlMs: Number(process.env.OTP_TTL_MS || 5 * 60 * 1000),
  holdMinutes: Number(process.env.HOLD_MINUTES || 5),
  lateCheckinMinutes: 30,
  overstayUnitMinutes: 30,
  overstayUnitRupees: 50,
  overstayUnitPaise: Number(process.env.OVERSTAY_UNIT_PAISE || 5000),
  platformCommissionRate: 0.12,
  platformCommissionBps: Number(process.env.PLATFORM_COMMISSION_BPS || 1200),
  gstRate: 0.18,
  gstBps: Number(process.env.GST_BPS || 1800),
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
    mock: youpiMock,
    apiUrl: process.env.YOUPI_API_URL || 'http://localhost:6100',
    checkoutUrl: process.env.YOUPI_CHECKOUT_URL || 'http://localhost:7000',
    merchantId: process.env.YOUPI_MERCHANT_ID || '',
    merchantKey: process.env.YOUPI_MERCHANT_KEY || '',
    webhookSecret: process.env.YOUPI_WEBHOOK_SECRET || '',
    webhookToleranceMs: Number(process.env.YOUPI_WEBHOOK_TOLERANCE_MS || 2 * 60 * 60 * 1000),
    timeoutMs: Number(process.env.YOUPI_TIMEOUT_MS || 15000),
    topupMin: Number(process.env.YOUPI_TOPUP_MIN || 10),
    topupMax: Number(process.env.YOUPI_TOPUP_MAX || 100000),
    topupMinPaise: Number(process.env.YOUPI_TOPUP_MIN_PAISE || 1000),
    topupMaxPaise: Number(process.env.YOUPI_TOPUP_MAX_PAISE || 10000000),
  },
};
