const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, Membership, GuardDevice, Spot, Building } = require('../models');
const { hasPermission, permissionsFor } = require('../permissions');

function idString(value) {
  if (value == null) return null;
  if (typeof value === 'object' && value._id != null) return String(value._id);
  return String(value);
}

async function resolveScope(userId, basePermissions = []) {
  const uid = idString(userId);
  const permissions = [...new Set(basePermissions || [])];
  if (permissions.includes('*')) return { scope: { global: true, userId: uid }, permissions };
  const membership = uid ? await Membership.findOne({ userId: uid, status: 'active' }).lean() : null;
  if (membership) {
    const memberPermissions = permissionsFor({ role: membership.role, permissions: membership.permissions });
    memberPermissions.forEach((permission) => {
      if (!permissions.includes(permission)) permissions.push(permission);
    });
    return {
      scope: {
        global: false,
        userId: uid,
        organizationId: idString(membership.organizationId),
        buildingIds: (membership.buildingIds || []).map(idString).filter(Boolean),
        role: membership.role,
      },
      permissions,
    };
  }
  return { scope: { global: false, userId: uid, legacy: true }, permissions };
}

async function attachScope(req, res, next) {
  if (!req.user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required' } });
  try {
    const resolved = await resolveScope(req.user.userId, req.user.permissions || []);
    req.scope = resolved.scope;
    req.user = { ...req.user, permissions: resolved.permissions };
    next();
  } catch (err) {
    next(err);
  }
}

function isScoped(req) {
  return Boolean(req && req.scope && !req.scope.global && !req.scope.legacy);
}

function isGlobalView(req) {
  if (!req || !req.user) return false;
  if (req.scope && req.scope.global) return true;
  return !isScoped(req) && hasPermission(req.user, 'admin:access');
}

function scopeMatches(scope, userId, target) {
  if (!scope) return false;
  if (scope.global) return true;
  if (userId && scope.userId && String(userId) === String(scope.userId)) return true;
  const buildingId = idString(target && target.buildingId);
  if (buildingId && (scope.buildingIds || []).includes(buildingId)) return true;
  const organizationId = idString(target && target.organizationId);
  if (organizationId && scope.organizationId && organizationId === scope.organizationId) return true;
  return false;
}

function canAccessSpot(req, spot) {
  if (!req || !req.user || !spot) return false;
  const userId = idString(req.user.userId);
  if (userId && idString(spot.hostId) === userId) return true;
  return scopeMatches(req.scope, null, spot);
}

async function canAccessBooking(req, booking, spot = null) {
  if (!req || !booking) return false;
  const userId = idString(req.user && req.user.userId);
  if (userId && [idString(booking.driverId), idString(booking.hostId)].includes(userId)) return true;
  const scopes = [req.scope, req.extraScope].filter(Boolean);
  if (!scopes.length) return Boolean(req.user && hasPermission(req.user, 'admin:access'));
  let target = null;
  for (const scope of scopes) {
    if (scope.global) continue;
    if (scope.legacy) {
      if (!req.user || !hasPermission(req.user, 'admin:access')) return false;
      continue;
    }
    if (!target) {
      if (!spot) spot = await Spot.findById(booking.spotId).select('buildingId organizationId').lean();
      target = {
        buildingId: idString(booking.buildingId) || idString(spot && spot.buildingId),
        organizationId: idString(booking.organizationId) || idString(spot && spot.organizationId),
      };
    }
    if (!scopeMatches(scope, null, target)) return false;
  }
  return true;
}

function resourceScopeFilter(req, ownerField) {
  if (!req || !req.user) return { _id: null };
  if (req.scope && req.scope.global) return {};
  const clauses = [{ [ownerField]: req.user.userId }];
  if (isScoped(req)) {
    if (req.scope.buildingIds.length) clauses.push({ buildingId: { $in: req.scope.buildingIds } });
    if (req.scope.organizationId) clauses.push({ organizationId: req.scope.organizationId });
  }
  return clauses.length === 1 ? clauses[0] : { $or: clauses };
}

function spotScopeFilter(req, ownerField = 'hostId') {
  return resourceScopeFilter(req, ownerField);
}

function bookingScopeFilter(req, ownerField = 'hostId') {
  return resourceScopeFilter(req, ownerField);
}

async function scopedUserIds(req) {
  if (!req || !req.user) return [];
  if (isGlobalView(req)) return null;
  if (!isScoped(req)) return [idString(req.user.userId)].filter(Boolean);
  const ids = new Set();
  const uid = idString(req.user.userId);
  if (uid) ids.add(uid);
  if (req.scope.organizationId) {
    const members = await Membership.find({ organizationId: req.scope.organizationId }).distinct('userId');
    members.forEach((memberId) => ids.add(String(memberId)));
  }
  if (req.scope.buildingIds.length) {
    const buildings = await Building.find({ _id: { $in: req.scope.buildingIds } }).select('hostId');
    buildings.forEach((building) => {
      if (building.hostId) ids.add(String(building.hostId));
    });
  }
  return [...ids];
}

function hashDeviceKey(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex');
}

async function attachGuardScope(req, res, next) {
  req.extraScope = null;
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
  const deviceKey = req.headers['x-guard-device-key'];
  try {
    if (bearer) {
      const payload = jwt.verify(bearer, config.jwtSecret);
      const user = await User.findById(payload.userId).select('blocked role permissions');
      if (!user || user.blocked) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Guard access denied' } });
      const basePermissions = permissionsFor(user);
      const actor = { ...payload, permissions: basePermissions };
      if (!hasPermission(actor, 'guard:verify') && !hasPermission(actor, 'admin:access')) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Guard verification not permitted' } });
      }
      const resolved = await resolveScope(payload.userId, basePermissions);
      req.user = { ...payload, role: user.role, permissions: resolved.permissions };
      req.scope = resolved.scope;
    }
    if (deviceKey) {
      const device = await GuardDevice.findOne({ deviceKeyHash: hashDeviceKey(deviceKey), status: 'active' }).lean();
      if (!device) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Unknown guard device' } });
      req.guardDevice = device;
      const deviceScope = {
        global: false,
        userId: null,
        organizationId: idString(device.organizationId),
        buildingIds: device.buildingId ? [String(device.buildingId)] : [],
        device: true,
      };
      if (req.user) req.extraScope = deviceScope;
      else req.scope = deviceScope;
      await GuardDevice.updateOne({ _id: device._id }, { $set: { lastSeenAt: new Date() } });
    }
    if (!req.user && !deviceKey) req.scope = { global: true, demo: true };
    next();
  } catch (err) {
    const unauthorized = err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError';
    return res.status(unauthorized ? 401 : 500).json({
      error: { code: unauthorized ? 'UNAUTHORIZED' : 'SERVER_ERROR', message: unauthorized ? 'Invalid session' : 'Guard authorization failed' },
    });
  }
}

module.exports = {
  attachScope,
  isScoped,
  isGlobalView,
  resolveScope,
  scopeMatches,
  canAccessSpot,
  canAccessBooking,
  spotScopeFilter,
  bookingScopeFilter,
  scopedUserIds,
  hashDeviceKey,
  attachGuardScope,
};
