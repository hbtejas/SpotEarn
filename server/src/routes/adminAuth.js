const crypto = require('crypto');
const router = require('express').Router();
const config = require('../config');
const { configured } = require('../auth/adminOidc');
const { adminAuth } = require('../middleware/adminSession');

const STATE_COOKIE = 'admin_oidc_state';
const SESSION_COOKIE = 'admin_session';

function base64url(buffer) {
  return buffer.toString('base64url');
}

function callbackUrl(req) {
  return config.adminAuth.redirectUri || `${req.protocol}://${req.get('host')}/api/admin/auth/callback`;
}

router.get('/config', (req, res) => {
  res.json({
    mode: config.adminAuth.mode,
    configured: configured(),
    issuer: config.adminAuth.issuer || null,
    clientId: config.adminAuth.clientId || null,
    callbackUrl: callbackUrl(req),
  });
});

router.get('/login', (req, res) => {
  if (config.adminAuth.mode !== 'oidc') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Admin SSO is disabled' } });
  if (!configured()) return res.status(503).json({ error: { code: 'ADMIN_SSO_UNAVAILABLE', message: 'Admin SSO is not configured' } });
  const verifier = base64url(crypto.randomBytes(48));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(24));
  res.cookie(STATE_COOKIE, base64url(Buffer.from(JSON.stringify({ state, verifier }))), {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    maxAge: 10 * 60 * 1000,
    path: '/api/admin/auth',
  });
  const authorize = new URL(`${config.adminAuth.issuer.replace(/\/$/, '')}/oauth2/authorize`);
  authorize.searchParams.set('client_id', config.adminAuth.clientId);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('scope', 'openid email profile');
  authorize.searchParams.set('redirect_uri', callbackUrl(req));
  authorize.searchParams.set('state', state);
  authorize.searchParams.set('code_challenge', challenge);
  authorize.searchParams.set('code_challenge_method', 'S256');
  res.redirect(authorize.toString());
});

router.get('/callback', async (req, res, next) => {
  try {
    if (config.adminAuth.mode !== 'oidc' || !configured()) throw Object.assign(new Error('Admin SSO is unavailable'), { status: 503, code: 'ADMIN_SSO_UNAVAILABLE' });
    const encoded = req.cookies?.[STATE_COOKIE] || (() => {
      const raw = String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${STATE_COOKIE}=`));
      return raw ? decodeURIComponent(raw.split('=').slice(1).join('=')) : '';
    })();
    if (!encoded) throw Object.assign(new Error('Missing admin login state'), { status: 400, code: 'BAD_STATE' });
    const stored = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!req.query.code || req.query.state !== stored.state) throw Object.assign(new Error('Invalid admin login state'), { status: 400, code: 'BAD_STATE' });

    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.adminAuth.clientId,
      code: String(req.query.code),
      redirect_uri: callbackUrl(req),
      code_verifier: stored.verifier,
    });
    if (config.adminAuth.clientSecret) form.set('client_secret', config.adminAuth.clientSecret);
    const response = await fetch(`${config.adminAuth.issuer.replace(/\/$/, '')}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Object.assign(new Error('Admin token exchange failed'), { status: 401, code: 'UNAUTHORIZED' });
    const tokens = await response.json();
    if (!tokens.id_token) throw Object.assign(new Error('Admin identity token missing'), { status: 401, code: 'UNAUTHORIZED' });
    res.clearCookie(STATE_COOKIE, { path: '/api/admin/auth' });
    res.cookie(SESSION_COOKIE, tokens.id_token, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'strict',
      maxAge: 60 * 60 * 1000,
      path: '/',
    });
    res.redirect('/admin');
  } catch (error) {
    next(error);
  }
});

router.get('/session', adminAuth, (req, res) => {
  res.json({ user: { id: req.user.userId, role: req.user.role, email: req.user.email || null, source: req.user.source || 'legacy' } });
});

router.post('/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ loggedOut: true });
});

module.exports = { router };
