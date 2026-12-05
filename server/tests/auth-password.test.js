const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setup, close, makeUser, tokenFor } = require('./helpers');
const { app } = require('../src/index');
const { User, AuthToken, RefreshSession } = require('../src/models');
const { hashPassword } = require('../src/services/password.service');

beforeEach(async () => { await setup(); });
after(async () => { await close(); });

let seq = 0;
function identity() {
  seq += 1;
  return { email: `person${Date.now()}${seq}@example.com`, phone: `98888${String(Date.now()).slice(-5)}${String(seq).padStart(2, '0')}` };
}
function auth(user) { return { Authorization: `Bearer ${tokenFor(user)}` }; }

async function verifiedUser(password = 'StrongPass1') {
  const id = identity();
  const user = await makeUser({ email: id.email, phone: id.phone, passwordHash: await hashPassword(password), emailVerifiedAt: new Date(), isVerified: true });
  return { user, password };
}

test('email/password registration creates a scrypt hash and requires verification', async () => {
  const id = identity();
  const register = await request(app).post('/api/auth/password/register').send({ name: 'Email User', email: id.email, phone: id.phone, password: 'StrongPass1' });
  assert.equal(register.status, 201, JSON.stringify(register.body));
  assert.equal(register.body.verificationRequired, true);
  assert.ok(register.body.devToken);
  const user = await User.findOne({ email: id.email });
  assert.ok(user.passwordHash.startsWith('scrypt$'));
  assert.notEqual(user.passwordHash, 'StrongPass1');
  assert.equal(user.emailVerifiedAt, undefined);
  assert.equal(await AuthToken.countDocuments({ userId: user._id, type: 'email_verify' }), 1);

  const beforeVerify = await request(app).post('/api/auth/password/login').send({ email: id.email, password: 'StrongPass1' });
  assert.equal(beforeVerify.status, 403);
  assert.equal(beforeVerify.body.error.code, 'EMAIL_NOT_VERIFIED');

  const verify = await request(app).post('/api/auth/email/verify').send({ token: register.body.devToken });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.ok(verify.body.token);
  assert.equal(verify.body.user.emailVerified, true);
  assert.equal((await User.findOne({ email: id.email })).emailVerifiedAt instanceof Date, true);

  const login = await request(app).post('/api/auth/password/login').send({ email: id.email, password: 'StrongPass1' });
  assert.equal(login.status, 200);
  assert.ok(login.body.refreshToken);
  const reuse = await request(app).post('/api/auth/email/verify').send({ token: register.body.devToken });
  assert.equal(reuse.status, 400);
});

test('registration validation, duplicate identities, and resend are safe', async () => {
  const id = identity();
  assert.equal((await request(app).post('/api/auth/password/register').send({ name: 'AA', email: id.email, phone: id.phone, password: 'short' })).status, 400);
  assert.equal((await request(app).post('/api/auth/password/register').send({ name: 'AA', email: 'not-an-email', phone: id.phone, password: 'StrongPass1' })).status, 400);
  const first = await request(app).post('/api/auth/password/register').send({ name: 'AA', email: id.email, phone: id.phone, password: 'StrongPass1' });
  assert.equal(first.status, 201);
  const duplicate = await request(app).post('/api/auth/password/register').send({ name: 'BB', email: id.email, phone: id.phone, password: 'StrongPass1' });
  assert.equal(duplicate.status, 409);
  const resend = await request(app).post('/api/auth/email/resend').send({ email: id.email });
  assert.equal(resend.status, 200);
  assert.ok(resend.body.devToken);
  assert.equal((await request(app).post('/api/auth/email/resend').send({ email: 'unknown@example.com' })).body.devToken, undefined);
});

test('password reset is single-use, revokes refresh sessions, and changes the password', async () => {
  const { user, password } = await verifiedUser();
  const login = await request(app).post('/api/auth/password/login').send({ email: user.email, password });
  assert.equal(login.status, 200);
  const refreshToken = login.body.refreshToken;
  const forgot = await request(app).post('/api/auth/password/forgot').send({ email: user.email });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.body.devToken);
  assert.equal((await request(app).post('/api/auth/password/forgot').send({ email: 'nobody@example.com' })).body.devToken, undefined);

  const reset = await request(app).post('/api/auth/password/reset').send({ token: forgot.body.devToken, password: 'EvenStronger2' });
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  assert.equal((await request(app).post('/api/auth/password/reset').send({ token: forgot.body.devToken, password: 'EvenStronger2' })).status, 400);
  assert.equal((await request(app).post('/api/auth/password/login').send({ email: user.email, password })).status, 401);
  assert.equal((await request(app).post('/api/auth/password/login').send({ email: user.email, password: 'EvenStronger2' })).status, 200);
  assert.equal((await request(app).post('/api/auth/refresh').send({ refreshToken })).status, 401);
  assert.equal((await RefreshSession.find({ userId: user._id, revokedAt: { $exists: false } })).length, 1);
});

test('refresh token is stored in an HttpOnly cookie and cleared on logout', async () => {
  const { user, password } = await verifiedUser();
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/password/login').send({ email: user.email, password });
  assert.equal(login.status, 200);
  const setCookie = String(login.headers['set-cookie'] || '');
  assert.ok(setCookie.includes('spotearn_refresh='));
  assert.ok(/HttpOnly/i.test(setCookie));
  const refreshed = await agent.post('/api/auth/refresh').send({});
  assert.equal(refreshed.status, 200, JSON.stringify(refreshed.body));
  const logout = await agent.post('/api/auth/logout').send({});
  assert.equal(logout.status, 200);
  const afterLogout = await agent.post('/api/auth/refresh').send({});
  assert.ok([400, 401].includes(afterLogout.status), `unexpected status ${afterLogout.status}`);
});

test('password lockout, change-password, and session revocation work', async () => {
  const { user, password } = await verifiedUser();
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await request(app).post('/api/auth/password/login').send({ email: user.email, password: 'WrongPass1' })).status, 401);
  }
  const locked = await request(app).post('/api/auth/password/login').send({ email: user.email, password });
  assert.equal(locked.status, 429);
  await User.updateOne({ _id: user._id }, { $set: { lockedUntil: new Date(Date.now() - 1000), failedPasswordAttempts: 0 } });
  const login = await request(app).post('/api/auth/password/login').send({ email: user.email, password });
  assert.equal(login.status, 200);
  const changed = await request(app).post('/api/auth/password/change').set(auth(user)).send({ currentPassword: password, newPassword: 'ChangedPass2' });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal((await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.refreshToken })).status, 401);
  assert.equal((await request(app).post('/api/auth/password/login').send({ email: user.email, password: 'ChangedPass2' })).status, 200);
});
