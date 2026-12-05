const router = require('express').Router();
const { z } = require('zod');
const { Spot, Booking, Review, City, Locality, Building } = require('../models');
const { auth } = require('./auth');
const { moneyBreakdown, haversine, RUPEE, escapeRegex, maskPhone } = require('../utils');
const { toPaise } = require('../money');
const { notifyMatchingSavedSearches } = require('../services/saved-search.service');
const { emitSpot } = require('../realtime');
const { requirePermission } = require('../permissions');
const { attachScope, canAccessSpot, spotScopeFilter } = require('../middleware/scope');

const ACTIVE = ['hold', 'confirmed', 'checkedIn'];

async function ensureGeoRefs({ hostId, city, locality, buildingName, address, lat, lng, capacity, autoSchedule, status, organizationId }) {
  const cityName = String(city || 'Bengaluru').trim();
  let cityDoc = await City.findOne({ name: cityName });
  if (!cityDoc) cityDoc = await City.create({ name: cityName, timezone: 'Asia/Kolkata', isActive: true });
  const localityName = String(locality || buildingName || 'Central').trim();
  const localityDoc = await Locality.findOneAndUpdate(
    { cityId: cityDoc._id, name: localityName },
    { $setOnInsert: { cityId: cityDoc._id, name: localityName, center: { lat, lng }, isActive: true } },
    { upsert: true, new: true }
  );
  const resolvedBuilding = String(buildingName || 'Unassigned building').trim();
  const building = await Building.findOneAndUpdate(
    { cityId: cityDoc._id, hostId, name: resolvedBuilding },
    {
      $set: { address, location: { type: 'Point', coordinates: [lng, lat] }, lat, lng, status, autoSchedule: autoSchedule || undefined },
      $setOnInsert: { cityId: cityDoc._id, localityId: localityDoc._id, hostId, name: resolvedBuilding, ...(organizationId ? { organizationId } : {}) },
    },
    { upsert: true, new: true }
  );
  if (capacity && capacity > (building.capacity || 1)) {
    building.capacity = capacity;
    await building.save();
  }
  return { cityId: cityDoc._id, localityId: localityDoc._id, buildingId: building._id };
}

async function overlapCount(spotId, start, end, excludeBookingId = null) {
  const q = {
    spotId,
    status: { $in: ACTIVE },
    startTime: { $lt: end },
    endTime: { $gt: start },
  };
  if (excludeBookingId) q._id = { $ne: excludeBookingId };
  return Booking.countDocuments(q);
}

function publicSpot(spot, distanceKm = null) {
  const s = spot.toJSON ? spot.toJSON() : { ...spot };
  const hostDoc = s.hostId && typeof s.hostId === 'object' ? s.hostId : null;
  s.hostId = hostDoc?._id || s.hostId;
  s.host = { _id: hostDoc?._id || s.hostId, name: hostDoc?.name || 'Host', rating: hostDoc?.rating || 0, isVerified: hostDoc?.isVerified, badges: hostDoc?.badges || [] };
  s.distanceKm = distanceKm != null ? RUPEE(distanceKm / 1000) : null;
  return s;
}

router.get('/nearby', async (req, res) => {
  const schema = z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radius: z.coerce.number().min(0.1).max(50).default(5),
    vehicleType: z.string().optional(),
    covered: z.coerce.boolean().optional(),
    cctv: z.coerce.boolean().optional(),
    evCharging: z.coerce.boolean().optional(),
    maxPrice: z.coerce.number().positive().optional(),
    availableNow: z.coerce.boolean().optional(),
    monthlyOnly: z.coerce.boolean().optional(),
    q: z.string().optional(),
    city: z.string().optional(),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const q = parsed.data;
  const filter = { status: 'approved', isListed: true };
  if (q.city) filter.city = new RegExp(`^${escapeRegex(q.city)}$`, 'i');
  if (q.vehicleType) filter.vehicleTypes = q.vehicleType;
  if (q.covered) filter['amenities.covered'] = true;
  if (q.cctv) filter['amenities.cctv'] = true;
  if (q.evCharging) filter['amenities.evCharging'] = true;
  if (q.maxPrice) filter.pricePerHour = { $lte: q.maxPrice };
  if (q.monthlyOnly) filter.pricePerMonth = { $exists: true, $gt: 0 };
  if (q.q) filter.$or = [{ title: new RegExp(escapeRegex(q.q), 'i') }, { address: new RegExp(escapeRegex(q.q), 'i') }, { buildingName: new RegExp(escapeRegex(q.q), 'i') }, { locality: new RegExp(escapeRegex(q.q), 'i') }];

  const agg = [
    { $geoNear: { near: { type: 'Point', coordinates: [q.lng, q.lat] }, distanceField: 'distanceKm', maxDistance: q.radius * 1000, spherical: true, query: filter } },
    { $lookup: { from: 'users', localField: 'hostId', foreignField: '_id', as: 'hostId' } },
    { $unwind: '$hostId' },
    { $limit: 60 },
  ];
  let spots = await Spot.aggregate(agg);
  const now = new Date();
  const enriched = [];
  for (const spot of spots) {
    const activeCount = await overlapCount(spot._id, now, new Date(now.getTime() + 3600000));
    const available = activeCount < spot.capacity;
    if (q.availableNow && !available) continue;
    const s = publicSpot(spot, spot.distanceKm);
    s.availableSlots = spot.capacity > 1 ? Math.max(0, spot.capacity - activeCount) : null;
    s.availableNow = available;
    s.activeStatus = available ? 'AVAILABLE' : 'BOOKED';
    enriched.push(s);
  }
  enriched.sort((a, b) => a.distanceKm - b.distanceKm);
  res.json({ spots: enriched, center: { lat: q.lat, lng: q.lng } });
});

router.get('/:id', async (req, res, next) => {
  if (req.params.id === 'my') return next();
  const spot = await Spot.findById(req.params.id).populate('hostId', 'name phone rating isVerified badges');
  if (!spot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  if (spot.status !== 'approved') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  const reviews = await Review.find({ toId: spot.hostId._id }).sort({ createdAt: -1 }).limit(20).populate('fromId', 'name');
  const s = publicSpot(spot);
  s.gateInstructions = spot.gateInstructions;
  s.societyRules = spot.societyRules || [];
  s.photos = spot.photos;
  s.amenities = spot.amenities;
  s.autoSchedule = spot.autoSchedule;
  s.capacity = spot.capacity;
  s.isBulk = spot.isBulk;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date();
    date.setDate(date.getDate() + i);
    const start = new Date(date); start.setHours(0, 0, 0, 0);
    const end = new Date(date); end.setHours(23, 59, 59, 999);
    const booked = await Booking.find({ spotId: spot._id, status: { $in: ['confirmed', 'checkedIn'] }, startTime: { $lt: end }, endTime: { $gt: start } }).select('startTime endTime');
    days.push({ date: date.toISOString().slice(0, 10), booked: booked.map((b) => ({ startTime: b.startTime, endTime: b.endTime })) });
  }
  res.json({ spot: s, host: { name: spot.hostId.name, maskedPhone: maskPhone(spot.hostId.phone), rating: spot.hostId.rating, badges: spot.hostId.badges || [] }, reviews: reviews.map((r) => ({ _id: r._id, rating: r.rating, comment: r.comment, from: { name: r.fromId?.name || 'User' }, createdAt: r.createdAt })), availability: days });
});

const spotSchema = z.object({
  title: z.string().min(3),
  address: z.string().min(5),
  city: z.string().min(2),
  locality: z.string().optional(),
  lat: z.coerce.number(),
  lng: z.coerce.number(),
  photos: z.array(z.string()).max(4).default([]),
  slotNo: z.string().optional(),
  buildingName: z.string().optional(),
  vehicleTypes: z.array(z.string()).min(1),
  pricePerHour: z.coerce.number().positive(),
  pricePerDay: z.coerce.number().positive().optional(),
  pricePerMonth: z.coerce.number().positive().optional(),
  amenities: z.object({ covered: z.boolean().optional(), cctv: z.boolean().optional(), evCharging: z.boolean().optional() }).default({}),
  gateInstructions: z.string().optional(),
  societyPermissionPhoto: z.string().optional(),
  societyRules: z.array(z.string()).default([]),
  autoSchedule: z.object({ start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/), days: z.array(z.number().min(0).max(6)).min(1) }).optional(),
});

router.post('/', auth, requirePermission('spots:manage'), attachScope, async (req, res) => {
  const parsed = spotSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const data = parsed.data;
  if (!data.pricePerDay && !data.pricePerMonth) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Provide at least daily or monthly price' } });
  const refs = await ensureGeoRefs({
    hostId: req.user.userId,
    city: data.city,
    locality: data.locality,
    buildingName: data.buildingName || data.title,
    address: data.address,
    lat: data.lat,
    lng: data.lng,
    capacity: 1,
    autoSchedule: data.autoSchedule,
    status: 'approved',
    organizationId: req.scope?.organizationId,
  });
  const spot = await Spot.create({
    hostId: req.user.userId,
    ...data,
    ...refs,
    organizationId: req.scope?.organizationId,
    timezone: 'Asia/Kolkata',
    location: { type: 'Point', coordinates: [data.lng, data.lat] },
    lat: data.lat,
    lng: data.lng,
    status: 'approved',
  });
  emitSpot(spot, 'spot_listed');
  res.json(publicSpot(spot));
});

router.patch('/:id', auth, requirePermission('spots:manage'), attachScope, async (req, res) => {
  const spot = await Spot.findById(req.params.id);
  if (!spot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  if (!canAccessSpot(req, spot)) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } });
  const allowed = ['title', 'address', 'city', 'locality', 'lat', 'lng', 'photos', 'slotNo', 'buildingName', 'vehicleTypes', 'pricePerHour', 'pricePerDay', 'pricePerMonth', 'amenities', 'gateInstructions', 'societyPermissionPhoto', 'societyRules', 'autoSchedule', 'capacity'];
  for (const k of allowed) if (req.body[k] !== undefined) spot[k] = req.body[k];
  for (const [rupeeField, paiseField] of [['pricePerHour', 'pricePerHourPaise'], ['pricePerDay', 'pricePerDayPaise'], ['pricePerMonth', 'pricePerMonthPaise']]) {
    if (req.body[rupeeField] !== undefined) spot[paiseField] = toPaise(req.body[rupeeField], rupeeField);
  }
  if (req.body.lat !== undefined && req.body.lng !== undefined) spot.location = { type: 'Point', coordinates: [req.body.lng, req.body.lat] };
  await spot.save();
  emitSpot(spot, spot.isListed ? 'spot_listed' : 'spot_unlisted');
  if (req.body.pricePerHour !== undefined || req.body.pricePerDay !== undefined || req.body.pricePerMonth !== undefined) {
    emitSpot(spot, 'price_changed');
  }
  res.json(publicSpot(spot));
});

router.patch('/:id/toggle', auth, requirePermission('spots:manage'), attachScope, async (req, res) => {
  const spot = await Spot.findById(req.params.id);
  if (!spot) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Spot not found' } });
  if (!canAccessSpot(req, spot)) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not allowed' } });
  spot.isListed = typeof req.body.isListed === 'boolean' ? req.body.isListed : !spot.isListed;
  spot.manualPaused = !spot.isListed;
  spot.autoHidden = false;
  await spot.save();
  emitSpot(spot, spot.isListed ? 'spot_listed' : 'spot_unlisted');
  if (spot.isListed && spot.status === 'approved') notifyMatchingSavedSearches(spot).catch((error) => console.error('[saved-search]', error.message));
  res.json(publicSpot(spot));
});

router.get('/my', auth, attachScope, async (req, res) => {
  const spots = await Spot.find(spotScopeFilter(req)).sort({ createdAt: -1 });
  const out = [];
  for (const spot of spots) {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const bookings = await Booking.find({ spotId: spot._id, startTime: { $gte: todayStart } }).sort({ startTime: 1 });
    const s = publicSpot(spot);
    s.todayBookings = bookings.map((b) => ({ _id: b._id, driverId: b.driverId, startTime: b.startTime, endTime: b.endTime, status: b.status, hostEarning: b.hostEarning, totalAmount: b.totalAmount }));
    out.push(s);
  }
  res.json(out);
});

const bulkSchema = z.object({
  buildingName: z.string().min(2),
  address: z.string().min(5),
  city: z.string().min(2),
  locality: z.string().optional(),
  lat: z.coerce.number(),
  lng: z.coerce.number(),
  count: z.coerce.number().int().min(1).max(200),
  slotPrefix: z.string().default('SLOT'),
  pricePerMonth: z.coerce.number().positive(),
  pricePerHour: z.coerce.number().positive().optional(),
  pricePerDay: z.coerce.number().positive().optional(),
  nightStart: z.string().regex(/^\d{2}:\d{2}$/).default('20:00'),
  nightEnd: z.string().regex(/^\d{2}:\d{2}$/).default('08:00'),
  photos: z.array(z.string()).max(4).default([]),
  gateInstructions: z.string().optional(),
});

router.post('/bulk', auth, requirePermission('spots:manage'), attachScope, async (req, res) => {
  const parsed = bulkSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: parsed.error.issues[0].message } });
  const d = parsed.data;
  const refs = await ensureGeoRefs({
    hostId: req.user.userId,
    city: d.city,
    locality: d.locality,
    buildingName: d.buildingName,
    address: d.address,
    lat: d.lat,
    lng: d.lng,
    capacity: d.count,
    autoSchedule: { start: d.nightStart, end: d.nightEnd, days: [0, 1, 2, 3, 4, 5, 6] },
    status: 'approved',
    organizationId: req.scope?.organizationId,
  });
  const spot = await Spot.create({
    hostId: req.user.userId,
    ...refs,
    timezone: 'Asia/Kolkata',
    title: `${d.buildingName} - ${d.count} shared spots`,
    address: d.address,
    city: d.city,
    locality: d.locality,
    lat: d.lat,
    lng: d.lng,
    location: { type: 'Point', coordinates: [d.lng, d.lat] },
    photos: d.photos,
    buildingName: d.buildingName,
    vehicleTypes: ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'],
    pricePerHour: d.pricePerHour || Math.round(d.pricePerMonth / 30),
    pricePerDay: d.pricePerDay || Math.round(d.pricePerMonth / 20),
    pricePerMonth: d.pricePerMonth,
    amenities: { covered: true, cctv: true, evCharging: false },
    isListed: true,
    isBulk: true,
    capacity: d.count,
    autoSchedule: { start: d.nightStart, end: d.nightEnd, days: [0, 1, 2, 3, 4, 5, 6] },
    status: 'approved',
    gateInstructions: d.gateInstructions || `Night residents: scan QR at ${d.buildingName} gate.`,
    societyRules: ['Monthly pass holders only during night mode.', 'Park only in assigned shared zone.'],
  });
  emitSpot(spot, 'spot_listed');
  res.json(publicSpot(spot));
});

module.exports = { router, overlapCount, publicSpot };
