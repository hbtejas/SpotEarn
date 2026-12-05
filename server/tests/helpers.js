process.env.NODE_ENV = 'test';
process.env.AUTH_LIMIT_MAX = '10000';
process.env.SEED_DEMO = 'false';
process.env.DEMO_VIEWERS = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_that_is_long_enough_123456';
process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
process.env.YOUPI_ENABLED = 'true';
process.env.YOUPI_MOCK = 'true';
process.env.YOUPI_WEBHOOK_SECRET = 'test_youpi_webhook_secret_1234567890';
process.env.YOUPI_MERCHANT_ID = 'test-merchant';
process.env.YOUPI_CHECKOUT_URL = 'http://localhost:7000';
delete process.env.MONGODB_URI;

const jwt = require('jsonwebtoken');
const { connect, close } = require('../src/db');
const config = require('../src/config');
const { User, Spot, Booking, Payment, Review, Payout, Dispute, Message, Notification, Otp, RefreshSession, AuthToken, SavedSearch, IdempotencyKey, OutboxEvent, LedgerEntry, AuditEvent, City, Locality, Building, Organization, Membership, GuardDevice, WebhookEvent, YoupiWebhookDelivery } = require('../src/models');

let counter = 0;
function phone() {
  counter += 1;
  return `9${String(Date.now()).slice(-6)}${String(counter).padStart(3, '0')}`;
}

function tokenFor(user) {
  return jwt.sign({ userId: user._id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
}

async function makeUser(overrides = {}) {
  return User.create({
    name: `Test User ${counter + 1}`,
    phone: phone(),
    role: 'driver',
    vehicleNumber: 'KA01TEST1',
    vehicleType: 'sedan',
    walletBalance: 1000,
    isVerified: true,
    ...overrides,
  });
}

async function makeSpot(host, overrides = {}) {
  return Spot.create({
    hostId: host._id,
    title: 'Test covered spot',
    address: 'Test Layout, Bengaluru',
    city: 'Bengaluru',
    locality: 'Koramangala',
    location: { type: 'Point', coordinates: [77.6245, 12.9352] },
    lat: 12.9352,
    lng: 77.6245,
    photos: [],
    slotNo: 'T-1',
    buildingName: 'Test Heights',
    vehicleTypes: ['sedan'],
    pricePerHour: 50,
    pricePerDay: 250,
    pricePerMonth: 3000,
    amenities: { covered: true, cctv: true, evCharging: false },
    isListed: true,
    autoSchedule: { start: '00:00', end: '23:59', days: [0, 1, 2, 3, 4, 5, 6] },
    status: 'approved',
    capacity: 1,
    gateInstructions: 'Test gate',
    societyRules: ['Test rule'],
    ...overrides,
  });
}

function futureRange(hours = 2, daysAhead = 1) {
  const start = new Date();
  start.setDate(start.getDate() + daysAhead);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + hours * 3600000);
  return { startTime: start.toISOString(), endTime: end.toISOString() };
}

async function reset() {
  await Promise.all([User, Spot, Booking, Payment, Review, Payout, Dispute, Message, Notification, Otp, RefreshSession, AuthToken, SavedSearch, IdempotencyKey, OutboxEvent, LedgerEntry, AuditEvent, City, Locality, Building, Organization, Membership, GuardDevice, WebhookEvent, YoupiWebhookDelivery].map((model) => model.deleteMany({})));
}

async function setup() {
  await connect();
  await reset();
}

module.exports = { setup, reset, close, makeUser, makeSpot, tokenFor, futureRange, phone, config };
