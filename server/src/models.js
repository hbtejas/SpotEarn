const mongoose = require('mongoose');

const VEHICLE_TYPES = ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'];
const BOOKING_STATUSES = ['hold', 'confirmed', 'checkedIn', 'checkedOut', 'cancelled', 'noShow'];
const DISPUTE_REASONS = ['overstay', 'wrongSpot', 'gateDenied', 'damage', 'other'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, index: true },
    email: { type: String, lowercase: true, trim: true },
    googleId: { type: String },
    role: { type: String, enum: ['driver', 'host', 'admin'], default: 'driver' },
    vehicleNumber: { type: String },
    vehicleType: { type: String, enum: VEHICLE_TYPES },
    walletBalance: { type: Number, default: 0 },
    rating: { type: Number, default: 5 },
    reviewCount: { type: Number, default: 0 },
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
  holdExpiresAt: Date,
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  qrToken: { type: String, unique: true, sparse: true },
  gateOtp: String,
  checkInPhoto: String,
  checkOutPhoto: String,
  checkedInAt: Date,
  checkedOutAt: Date,
  cancelledAt: Date,
  cancelReason: String,
  cancelledBy: { type: String, enum: ['driver', 'host', 'system'] },
  overstayAmount: { type: Number, default: 0 },
  overstayUnpaid: { type: Number, default: 0 },
  refundAmount: { type: Number, default: 0 },
  hostEarlyReturnAt: Date,
  reminded15: { type: Boolean, default: false },
  renewalReminded: { type: Boolean, default: false },
  reviewRequested: { type: Boolean, default: false },
  vehicleNumber: String,
}, { timestamps: true });
bookingSchema.index({ spotId: 1, status: 1, startTime: 1, endTime: 1 });

const paymentSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, enum: ['upi', 'card', 'wallet', 'razorpay'], required: true },
  amount: { type: Number, required: true },
  status: { type: String, enum: ['created', 'escrow', 'released', 'refunded', 'failed', 'due'], default: 'created' },
  providerOrderId: String,
  providerPaymentId: String,
  refundedAmount: { type: Number, default: 0 },
  meta: mongoose.Schema.Types.Mixed,
}, { timestamps: true });
paymentSchema.index({ bookingId: 1, status: 1 });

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
  upiId: { type: String, required: true },
  status: { type: String, enum: ['requested', 'paid', 'rejected'], default: 'requested' },
  processedAt: Date,
}, { timestamps: true });

const disputeSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, enum: DISPUTE_REASONS, required: true },
  description: { type: String, default: '' },
  status: { type: String, enum: ['open', 'resolved', 'rejected'], default: 'open' },
  refundAmount: { type: Number, default: 0 },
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
  VEHICLE_TYPES,
  BOOKING_STATUSES,
};
