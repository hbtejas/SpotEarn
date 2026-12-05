const config = require('../config');
const { auth } = require('../routes/auth');
const { hasPermission } = require('../permissions');
const { verifyAdminToken } = require('../auth/adminOidc');

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function tokenFromRequest(req) {
  const cookieToken = readCookie(req, 'admin_session');
  if (cookieToken) return cookieToken;
  const authorization = String(req.headers.authorization || '');
  if (authorization.startsWith('Bearer ')) return authorization.slice(7);
  return null;
}

function requireAdmin(user) {
  if (!user || !hasPermission(user, 'admin:access')) {
    throw Object.assign(new Error('Admin access required'), { status: 403, code: 'FORBIDDEN' });
  }
}

function adminAuth(req, res, next) {
  if (config.adminAuth.mode !== 'oidc') {
    return auth(req, res, () => {
      try {
        requireAdmin(req.user);
        next();
      } catch (error) {
        next(error);
      }
    });
  }
  return verifyAdminToken(tokenFromRequest(req))
    .then((claims) => {
      requireAdmin(claims);
      req.user = claims;
      next();
    })
    .catch(next);
}

module.exports = { adminAuth, tokenFromRequest };
