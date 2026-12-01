const crypto = require('crypto');
const config = require('../config');
const { permissionsFor } = require('../permissions');

const GROUP_ROLES = {
  'spotearn-admin': 'admin',
  'spotearn-support': 'support',
  'spotearn-finance': 'finance',
};

let jwksCache = { value: null, expiresAt: 0 };

function configured() {
  const { issuer, audience, jwksUri } = config.adminAuth;
  return Boolean(issuer && audience && jwksUri);
}

function decodeSegment(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
}

async function jwks() {
  if (jwksCache.value && jwksCache.expiresAt > Date.now()) return jwksCache.value;
  const response = await fetch(config.adminAuth.jwksUri, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Unable to load admin identity keys');
  jwksCache = { value: await response.json(), expiresAt: Date.now() + 10 * 60 * 1000 };
  return jwksCache.value;
}

function rolesFromGroups(payload) {
  const groups = payload[config.adminAuth.groupsClaim] || payload.groups || [];
  const list = Array.isArray(groups) ? groups.map(String) : [String(groups)];
  return list.map((group) => GROUP_ROLES[group]).filter(Boolean);
}

async function verifyAdminToken(token) {
  if (!configured()) throw Object.assign(new Error('Admin SSO is not configured'), { status: 503, code: 'ADMIN_SSO_UNAVAILABLE' });
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw Object.assign(new Error('Invalid admin token'), { status: 401, code: 'UNAUTHORIZED' });
  const header = decodeSegment(parts[0]);
  if (header.alg !== 'RS256' || !header.kid) throw Object.assign(new Error('Unsupported admin token algorithm'), { status: 401, code: 'UNAUTHORIZED' });

  const keys = (await jwks()).keys || [];
  const jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) throw Object.assign(new Error('Unknown admin signing key'), { status: 401, code: 'UNAUTHORIZED' });

  const verified = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(parts[2], 'base64url')
  );
  if (!verified) throw Object.assign(new Error('Invalid admin token signature'), { status: 401, code: 'UNAUTHORIZED' });

  const payload = decodeSegment(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== config.adminAuth.issuer) throw Object.assign(new Error('Invalid admin token issuer'), { status: 401, code: 'UNAUTHORIZED' });
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.adminAuth.audience)) throw Object.assign(new Error('Invalid admin token audience'), { status: 401, code: 'UNAUTHORIZED' });
  if (payload.exp && payload.exp < now) throw Object.assign(new Error('Admin token expired'), { status: 401, code: 'UNAUTHORIZED' });
  if (payload.nbf && payload.nbf > now) throw Object.assign(new Error('Admin token not active'), { status: 401, code: 'UNAUTHORIZED' });

  const requiredAmr = config.adminAuth.requiredAmr;
  const amr = Array.isArray(payload.amr) ? payload.amr.map(String) : [];
  if (requiredAmr && !amr.includes(requiredAmr) && payload.mfa !== true) {
    throw Object.assign(new Error('MFA is required for admin access'), { status: 403, code: 'MFA_REQUIRED' });
  }

  const roles = rolesFromGroups(payload);
  if (!roles.length) throw Object.assign(new Error('No admin role in token'), { status: 403, code: 'FORBIDDEN' });
  const role = roles.includes('admin') ? 'admin' : roles[0];
  return { userId: payload.sub, role, permissions: permissionsFor({ role, permissions: [] }), source: 'oidc', email: payload.email };
}

function resetJwksCache() {
  jwksCache = { value: null, expiresAt: 0 };
}

module.exports = { configured, verifyAdminToken, resetJwksCache, GROUP_ROLES };
