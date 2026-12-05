const mongoose = require('mongoose');
const { syncMoneyDocument } = require('./money');

const VEHICLE_TYPES = ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'];
const BOOKING_STATUSES = ['hold', 'confirmed', 'checkedIn', 'checkedOut', 'cancelled', 'noShow'];
const DISPUTE_REASONS = ['overstay', 'wrongSpot', 'gateDenied', 'damage', 'other'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, index: true },
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true, index: true },
    emailVerifiedAt: Date,
    passwordHash: String,
    passwordChangedAt: Date,
    passwordVersion: { type: Number, default: 0 },
    failedPasswordAttempts: { type: Number, default: 0 },
    lockedUntil: Date,
    googleId: { type: String },
    role: { type: String, enum: ['driver', 'host', 'admin', 'building_manager', 'org_admin', 'support', 'finance', 'guard'], default: 'driver' },
    permissions: { type: [String], default: [] },
    vehicleNumber: { type: String },
    vehicleType: { type: String, enum: VEHICLE_TYPES },
    walletBalance: { type: Number, default: 0 },
    walletBalancePaise: { type: Number, min: 0 },
    rating: { type: Number, default: 5 },
    reviewCount: { type: Number, default: 0 },
    favoriteSpotIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Spot' }],
    isVerified: { type: Boolean, default: true },
    badges: { type: [String], default: [] },
    blocked: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

const amenitySchema = { covered: { type: Boolean, default: false }, cctv: { type: Boolean, default: false }, evCharging: { type: Boolean, default: false } };

const spotSchema = new mongoose.Schema({
  hostId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true },
  address: { type: String, required: true },
  city: { type: String, required: true, index: true },
  cityId: { type: mongoose.Schema.Types.ObjectId, ref: 'City', index: true },
  localityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Locality', index: true },
  buildingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Building', index: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
  timezone: { type: String, default: 'Asia/Kolkata' },
  locality: { type: String },
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
  lat: Number,
  lng: Number,
  photos: { type: [String], default: [] },
  slotNo: { type: String },
  buildingName: { type: String, index: true },
  vehicleTypes: { type: [String], enum: VEHICLE_TYPES, default: ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'] },
  pricePerHour: { type: Number, required: true },
  pricePerDay: { type: Number },
  pricePerMonth: { type: Number },
  pricePerHourPaise: { type: Number, min: 0 },
  pricePerDayPaise: { type: Number, min: 0 },
  pricePerMonthPaise: { type: Number, min: 0 },
  amenities: amenitySchema,
  isListed: { type: Boolean, default: true, index: true },
  autoHidden: { type: Boolean, default: false },
  manualPaused: { type: Boolean, default: false },
  autoSchedule: {
    start: { type: String, default: '09:00' },
    end: { type: String, default: '19:00' },
    days: { type: [Number], default: [1, 2, 3, 4, 5] },
  },
  rating: { type: Number, default: 0 },
  reviewCount: { type: Number, default: 0 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved', index: true },
  capacity: { type: Number, default: 1, min: 1 },
  isBulk: { type: Boolean, default: false },
  gateInstructions: { type: String },
  societyPermissionPhoto: { type: String },
  societyRules: { type: [String], default: [] },
}, { timestamps: true });
spotSchema.index({ location: '2dsphere' });
spotSchema.index({ status: 1, isListed: 1 });

const bookingSchema = new mongoose.Schema({
  spotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Spot', required: true, index: true },
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  hostId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  buildingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Building', index: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
  startTime: { type: Date, required: true, index: true },
  endTime: { type: Date, required: true, index: true },
  type: { type: String, enum: ['hourly', 'fullDay', 'monthly'], required: true },
  autoRenew: { type: Boolean, default: false },
  status: { type: String, enum: BOOKING_STATUSES, default: 'hold', index: true },
  baseAmount: Number,
  commission: Number,
  gst: Number,
  totalAmount: Number,
  hostEarning: Number,
  baseAmountPaise: { type: Number, min: 0 },
  commissionPaise: { type: Number, min: 0 },
  gstPaise: { type: Number, min: 0 },
  totalAmountPaise: { type: Number, min: 0 },
  hostEarningPaise: { type: Number, min: 0 },
  holdExpiresAt: Date,
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  qrToken: { type: String, unique: true, sparse: true },
  gateOtp: String,
  checkInPhoto: String,
  checkOutPhoto: String,
  checkedInAt: Date,
  checkedOutAt: Date,
  exitVerifiedAt: Date,
  exitedAt: Date,
  exitVerifiedBy: String,
  exitDeviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'GuardDevice' },
  cancelledAt: Date,
  cancelReason: String,
  cancelledBy: { type: String, enum: ['driver', 'host', 'system'] },
  overstayAmount: { type: Number, default: 0 },
  overstayUnpaid: { type: Number, default: 0 },
  refundAmount: { type: Number, default: 0 },
  overstayAmountPaise: { type: Number, min: 0 },
  overstayUnpaidPaise: { type: Number, min: 0 },
  refundAmountPaise: { type: Number, min: 0 },
  hostEarlyReturnAt: Date,
  reminded15: { type: Boolean, default: false },
  renewalReminded: { type: Boolean, default: false },
  reviewRequested: { type: Boolean, default: false },
  vehicleNumber: String,
}, { timestamps: true });
bookingSchema.index({ spotId: 1, status: 1, startTime: 1, endTime: 1 });
bookingSchema.index({ buildingId: 1, status: 1 });
bookingSchema.index({ organizationId: 1, status: 1 });

const paymentSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, enum: ['upi', 'card', 'wallet', 'razorpay', 'youpi'], required: true },
  amount: { type: Number, required: true },
  amountPaise: { type: Number, min: 0 },
  status: { type: String, enum: ['created', 'escrow', 'released', 'refunded', 'failed', 'due'], default: 'created' },
  gateway: { type: String, enum: ['youpi', 'razorpay', 'internal'], default: 'internal' },
  purpose: { type: String, enum: ['booking', 'wallet_topup'], default: 'booking' },
  lifecycleStatus: { type: String, enum: ['CREATED', 'PENDING', 'OBSERVED', 'RECONCILED', 'FAILED', 'EXPIRED', 'CANCELLED'], default: 'CREATED', index: true },
  currency: { type: String, default: 'INR' },
  expectedAmountPaise: Number,
  gatewayOrderId: String,
  youpiPaymentId: String,
  utr: { type: String },
  verificationLevel: Number,
  settlementState: String,
  gatewayStatus: String,
  observedAt: Date,
  reconciledAt: Date,
  expiresAt: Date,
  cancelledAt: Date,
  fulfilledAt: Date,
  failureReason: String,
  metadata: mongoose.Schema.Types.Mixed,
  providerOrderId: String,
  providerPaymentId: String,
  refundedAmount: { type: Number, default: 0 },
  refundedAmountPaise: { type: Number, min: 0 },
  meta: mongoose.Schema.Types.Mixed,
}, { timestamps: true });
paymentSchema.index({ bookingId: 1, status: 1 });
paymentSchema.index({ bookingId: 1 }, { unique: true, partialFilterExpression: { status: 'escrow' }, name: 'unique_escrow_per_booking' });
paymentSchema.index({ gatewayOrderId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ youpiPaymentId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ utr: 1 }, { unique: true, sparse: true });
paymentSchema.index({ userId: 1, createdAt: -1 });

const messageSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true },
  readBy: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
}, { timestamps: true });

const reviewSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  fromId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  toId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, default: '' },
}, { timestamps: true });
reviewSchema.index({ bookingId: 1, fromId: 1 }, { unique: true });

const payoutSchema = new mongoose.Schema({
  hostId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  amount: { type: Number, required: true },
  amountPaise: { type: Number, min: 0 },
  upiId: { type: String, required: true },
  status: { type: String, enum: ['requested', 'approved', 'processing', 'paid', 'failed', 'rejected'], default: 'requested', index: true },
  provider: { type: String, default: 'manual' },
  providerRef: String,
  utr: String,
  failureReason: String,
  adminNote: String,
  idempotencyKey: String,
  processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  approvedAt: Date,
  paidAt: Date,
  failedAt: Date,
  rejectedAt: Date,
  processedAt: Date,
}, { timestamps: true });
payoutSchema.index({ hostId: 1, status: 1 });
payoutSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

const disputeSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, enum: DISPUTE_REASONS, required: true },
  description: { type: String, default: '' },
  status: { type: String, enum: ['open', 'resolved', 'rejected'], default: 'open' },
  refundAmount: { type: Number, default: 0 },
  refundAmountPaise: { type: Number, min: 0 },
  adminNote: { type: String, default: '' },
  resolvedAt: Date,
}, { timestamps: true });

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  body: { type: String, default: '' },
  data: mongoose.Schema.Types.Mixed,
  read: { type: Boolean, default: false },
}, { timestamps: true });

const otpSchema = new mongoose.Schema({
  phone: { type: String, required: true, index: true },
  otp: String,
  expiresAt: Date,
  attempts: { type: Number, default: 0 },
}, { timestamps: false });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const spotLockSchema = new mongoose.Schema({
  _id: String,
  owner: String,
  expiresAt: { type: Date, index: { expireAfterSeconds: 0 } },
});

const citySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  state: { type: String, default: '' },
  timezone: { type: String, default: 'Asia/Kolkata' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

const localitySchema = new mongoose.Schema({
  cityId: { type: mongoose.Schema.Types.ObjectId, ref: 'City', required: true, index: true },
  name: { type: String, required: true, trim: true },
  center: { lat: Number, lng: Number },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
localitySchema.index({ cityId: 1, name: 1 }, { unique: true });

const organizationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  settings: mongoose.Schema.Types.Mixed,
}, { timestamps: true });

const buildingSchema = new mongoose.Schema({
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
  hostId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  cityId: { type: mongoose.Schema.Types.ObjectId, ref: 'City', required: true, index: true },
  localityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Locality', index: true },
  name: { type: String, required: true },
  address: { type: String, required: true },
  location: { type: { type: String, enum: ['Point'], default: 'Point' }, coordinates: { type: [Number], required: true } },
  lat: Number,
  lng: Number,
  capacity: { type: Number, default: 1, min: 1 },
  autoSchedule: { start: { type: String, default: '00:00' }, end: { type: String, default: '23:59' }, days: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] } },
  societyRules: { type: [String], default: [] },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved', index: true },
}, { timestamps: true });
buildingSchema.index({ location: '2dsphere' });

const membershipSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
  buildingIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Building' }], default: [] },
  role: { type: String, enum: ['org_admin', 'building_manager', 'support', 'finance', 'guard'], required: true },
  permissions: { type: [String], default: [] },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
}, { timestamps: true });
membershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });

const refreshSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true, index: true },
  family: { type: String, required: true, index: true },
  expiresAt: Date,
  revokedAt: Date,
  replacedBy: String,
  userAgent: String,
  ip: String,
}, { timestamps: true });
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const authTokenSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['email_verify', 'password_reset'], required: true, index: true },
  tokenHash: { type: String, required: true, unique: true, index: true },
  expiresAt: { type: Date, required: true },
  usedAt: Date,
  requestedIp: String,
  userAgent: String,
}, { timestamps: true });
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const savedSearchSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  label: { type: String, maxlength: 80, default: 'Saved search' },
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
  enabled: { type: Boolean, default: true },
  notifiedSpotIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Spot' }],
  lastNotifiedAt: Date,
}, { timestamps: true });
savedSearchSchema.index({ enabled: 1, userId: 1 });

const idempotencyKeySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  scope: { type: String, required: true },
  key: { type: String, required: true },
  requestHash: String,
  status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
  statusCode: Number,
  response: mongoose.Schema.Types.Mixed,
  expiresAt: Date,
}, { timestamps: true });
idempotencyKeySchema.index({ userId: 1, scope: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const outboxEventSchema = new mongoose.Schema({
  type: { type: String, required: true, index: true },
  payload: mongoose.Schema.Types.Mixed,
  status: { type: String, enum: ['pending', 'processing', 'dispatched', 'failed'], default: 'pending', index: true },
  attempts: { type: Number, default: 0 },
  availableAt: { type: Date, default: Date.now, index: true },
  dispatchedAt: Date,
  lastError: String,
}, { timestamps: true });

const ledgerEntrySchema = new mongoose.Schema({
  transactionId: { type: String, required: true, index: true },
  sequence: { type: Number, required: true },
  account: { type: String, required: true, index: true },
  debit: { type: Number, default: 0 },
  credit: { type: Number, default: 0 },
  debitPaise: { type: Number, min: 0 },
  creditPaise: { type: Number, min: 0 },
  currency: { type: String, default: 'INR' },
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', index: true },
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', index: true },
  payoutId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payout', index: true },
  meta: mongoose.Schema.Types.Mixed,
}, { timestamps: true });
ledgerEntrySchema.index({ transactionId: 1, sequence: 1 }, { unique: true });

const auditEventSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  action: { type: String, required: true, index: true },
  resourceType: { type: String, required: true },
  resourceId: String,
  before: mongoose.Schema.Types.Mixed,
  after: mongoose.Schema.Types.Mixed,
  ip: String,
  userAgent: String,
  meta: mongoose.Schema.Types.Mixed,
}, { timestamps: true });

const guardDeviceSchema = new mongoose.Schema({
  buildingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Building', required: true, index: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
  name: { type: String, required: true },
  deviceKeyHash: { type: String, unique: true, sparse: true },
  pairingCodeHash: { type: String },
  pairingExpiresAt: Date,
  status: { type: String, enum: ['pending', 'active', 'revoked'], default: 'pending' },
  lastSeenAt: Date,
}, { timestamps: true });

const webhookEventSchema = new mongoose.Schema({
  provider: { type: String, required: true, index: true },
  eventId: { type: String, required: true },
  payload: mongoose.Schema.Types.Mixed,
  status: { type: String, enum: ['received', 'processed', 'failed'], default: 'received', index: true },
  processedAt: Date,
  error: String,
}, { timestamps: true });
webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

const youpiWebhookDeliverySchema = new mongoose.Schema({
  provider: { type: String, default: 'youpi' },
  deliveryId: { type: String, required: true },
  event: String,
  payloadHash: String,
  status: { type: String, enum: ['processing', 'processed', 'failed'], default: 'processing', index: true },
  payload: mongoose.Schema.Types.Mixed,
  lastError: String,
}, { timestamps: true });
youpiWebhookDeliverySchema.index({ provider: 1, deliveryId: 1 }, { unique: true });

userSchema.pre('validate', function syncUserMoney() {
  syncMoneyDocument(this, [['walletBalancePaise', 'walletBalance']]);
});

spotSchema.pre('validate', function syncSpotMoney() {
  syncMoneyDocument(this, [
    ['pricePerHourPaise', 'pricePerHour'],
    ['pricePerDayPaise', 'pricePerDay'],
    ['pricePerMonthPaise', 'pricePerMonth'],
  ]);
});

bookingSchema.pre('validate', function syncBookingMoney() {
  syncMoneyDocument(this, [
    ['baseAmountPaise', 'baseAmount'],
    ['commissionPaise', 'commission'],
    ['gstPaise', 'gst'],
    ['totalAmountPaise', 'totalAmount'],
    ['hostEarningPaise', 'hostEarning'],
    ['overstayAmountPaise', 'overstayAmount'],
    ['overstayUnpaidPaise', 'overstayUnpaid'],
    ['refundAmountPaise', 'refundAmount'],
  ]);
});

paymentSchema.pre('validate', function syncPaymentMoney() {
  syncMoneyDocument(this, [
    ['amountPaise', 'amount'],
    ['refundedAmountPaise', 'refundedAmount'],
  ]);
  if (this.amountPaise != null && this.expectedAmountPaise == null) this.expectedAmountPaise = this.amountPaise;
});

payoutSchema.pre('validate', function syncPayoutMoney() {
  syncMoneyDocument(this, [['amountPaise', 'amount']]);
});

disputeSchema.pre('validate', function syncDisputeMoney() {
  syncMoneyDocument(this, [['refundAmountPaise', 'refundAmount']]);
});

ledgerEntrySchema.pre('validate', function syncLedgerMoney() {
  syncMoneyDocument(this, [
    ['debitPaise', 'debit'],
    ['creditPaise', 'credit'],
  ]);
});

module.exports = {
  User: mongoose.model('User', userSchema),
  Spot: mongoose.model('Spot', spotSchema),
  Booking: mongoose.model('Booking', bookingSchema),
  Payment: mongoose.model('Payment', paymentSchema),
  Message: mongoose.model('Message', messageSchema),
  Review: mongoose.model('Review', reviewSchema),
  Payout: mongoose.model('Payout', payoutSchema),
  Dispute: mongoose.model('Dispute', disputeSchema),
  Notification: mongoose.model('Notification', notificationSchema),
  Otp: mongoose.model('Otp', otpSchema),
  SpotLock: mongoose.model('SpotLock', spotLockSchema),
  City: mongoose.model('City', citySchema),
  Locality: mongoose.model('Locality', localitySchema),
  Organization: mongoose.model('Organization', organizationSchema),
  Building: mongoose.model('Building', buildingSchema),
  Membership: mongoose.model('Membership', membershipSchema),
  RefreshSession: mongoose.model('RefreshSession', refreshSessionSchema),
  AuthToken: mongoose.model('AuthToken', authTokenSchema),
  SavedSearch: mongoose.model('SavedSearch', savedSearchSchema),
  IdempotencyKey: mongoose.model('IdempotencyKey', idempotencyKeySchema),
  OutboxEvent: mongoose.model('OutboxEvent', outboxEventSchema),
  LedgerEntry: mongoose.model('LedgerEntry', ledgerEntrySchema),
  AuditEvent: mongoose.model('AuditEvent', auditEventSchema),
  GuardDevice: mongoose.model('GuardDevice', guardDeviceSchema),
  WebhookEvent: mongoose.model('WebhookEvent', webhookEventSchema),
  YoupiWebhookDelivery: mongoose.model('YoupiWebhookDelivery', youpiWebhookDeliverySchema),
  VEHICLE_TYPES,
  BOOKING_STATUSES,
};
