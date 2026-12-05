const ROLE_PERMISSIONS = {
  driver: ['bookings:create', 'bookings:read', 'messages:write'],
  host: ['bookings:create', 'bookings:read', 'spots:manage', 'earnings:read', 'messages:write'],
  building_manager: ['spots:manage', 'buildings:manage', 'guard:verify', 'bookings:read'],
  org_admin: ['org:manage', 'buildings:manage', 'spots:manage', 'earnings:read', 'bookings:read'],
  guard: ['guard:verify'],
  support: ['admin:access', 'admin:read', 'bookings:read', 'users:block', 'disputes:resolve', 'spots:approve', 'audit:read'],
  finance: ['admin:access', 'admin:read', 'bookings:read', 'finance:read', 'finance:refund', 'payouts:read', 'payouts:manage', 'audit:read'],
  admin: ['*'],
};

function permissionsFor(user) {
  const rolePermissions = ROLE_PERMISSIONS[user?.role] || [];
  const explicit = Array.isArray(user?.permissions) ? user.permissions : [];
  return [...new Set([...rolePermissions, ...explicit])];
}

function hasPermission(user, permission) {
  const permissions = permissionsFor(user);
  return permissions.includes('*') || permissions.includes(permission);
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required' } });
    if (!hasPermission(req.user, permission)) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions' } });
    next();
  };
}

function requireAnyPermission(permissions) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required' } });
    if (!permissions.some((permission) => hasPermission(req.user, permission))) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions' } });
    next();
  };
}

module.exports = { ROLE_PERMISSIONS, permissionsFor, hasPermission, requirePermission, requireAnyPermission };
