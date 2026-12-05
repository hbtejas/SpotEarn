import { preflight, assertOrigin } from '../_shared/cors.ts';
import { json, error, handleError, parseJson } from '../_shared/response.ts';
import { admin, anon, userClientFromRequest, userFromRequest, profileFor } from '../_shared/supabase.ts';
import { serializeRefreshCookie, clearRefreshCookie, verifiedRefreshToken } from '../_shared/cookies.ts';

function normalizePhone(phone: string) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

function ip(req: Request) {
  return (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
}

async function withinLimit(key: string, limit: number, seconds: number) {
  const { data, error: limitError } = await admin.rpc('consume_rate_limit', { p_key: key, p_limit: limit, p_window_seconds: seconds });
  if (limitError) throw limitError;
  return data !== false;
}

async function recordAttempt(phone: string, req: Request, success: boolean) {
  await admin.from('login_attempts').insert({ phone, ip: ip(req), success });
}

async function locked(phone: string) {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count } = await admin.from('login_attempts').select('id', { count: 'exact', head: true }).eq('phone', phone).eq('success', false).gte('created_at', since);
  return (count || 0) >= 10;
}

async function sendOtp(req: Request) {
  const body = await parseJson(req);
  const phone = normalizePhone(body.phone);
  if (!/^\+91\d{10}$/.test(phone)) throw Object.assign(new Error('Enter a valid Indian phone number'), { status: 400, code: 'BAD_PHONE' });
  if (await locked(phone)) return error(req, 'Too many failed attempts. Try again in 15 minutes.', 423, 'ACCOUNT_LOCKED');
  if (!(await withinLimit(`otp:${phone}`, 3, 3600))) return error(req, 'Too many OTP requests. Try again later.', 429, 'OTP_RATE_LIMIT');
  if (!(await withinLimit(`otp-ip:${ip(req)}`, 20, 600))) return error(req, 'Too many requests. Try again later.', 429, 'RATE_LIMIT');
  const { error: otpError } = await anon.auth.signInWithOtp({ phone, options: { shouldCreateUser: true } });
  if (otpError) return error(req, otpError.message, 400, 'OTP_SEND_FAILED');
  return json(req, { ok: true });
}

async function verifyOtp(req: Request) {
  const body = await parseJson(req);
  const phone = normalizePhone(body.phone);
  const token = String(body.token || '');
  if (!/^\+91\d{10}$/.test(phone) || !/^\d{6}$/.test(token)) return error(req, 'Enter a valid phone and 6-digit OTP', 400, 'BAD_REQUEST');
  if (await locked(phone)) return error(req, 'Too many failed attempts. Try again in 15 minutes.', 423, 'ACCOUNT_LOCKED');
  if (!(await withinLimit(`verify:${phone}:${ip(req)}`, 5, 600))) return error(req, 'Too many attempts. Try again later.', 429, 'RATE_LIMIT');

  const { data, error: verifyError } = await anon.auth.verifyOtp({ phone, token, type: 'sms' });
  if (verifyError || !data.session || !data.user) {
    await recordAttempt(phone, req, false);
    return error(req, 'Invalid or expired OTP', 401, 'INVALID_OTP');
  }

  const role = body.role === 'host' ? 'host' : 'driver';
  let profile = await profileFor(data.user.id);
  if (profile?.blocked) {
    await recordAttempt(phone, req, false);
    return error(req, 'Account unavailable', 403, 'ACCOUNT_BLOCKED');
  }
  if (!profile) {
    const { data: created, error: createError } = await admin.from('profiles').insert({
      id: data.user.id,
      name: String(body.name || data.user.user_metadata?.name || 'SpotEarn user').slice(0, 80),
      phone: data.user.phone || phone,
      email: data.user.email || null,
      role,
      is_verified: true,
    }).select('*').single();
    if (createError) throw createError;
    profile = created;
  }
  await recordAttempt(phone, req, true);
  return json(req, { accessToken: data.session.access_token, profile }, 200, { 'Set-Cookie': await serializeRefreshCookie(data.session.refresh_token) });
}

async function refresh(req: Request) {
  const token = await verifiedRefreshToken(req);
  if (!token) return json(req, { error: { code: 'NO_SESSION', message: 'No active session' } }, 401, { 'Set-Cookie': clearRefreshCookie() });
  const { data, error: refreshError } = await anon.auth.refreshSession({ refresh_token: token });
  if (refreshError || !data.session) return json(req, { error: { code: 'NO_SESSION', message: 'Session expired' } }, 401, { 'Set-Cookie': clearRefreshCookie() });
  const profile = await profileFor(data.user?.id || '');
  if (!profile || profile.blocked) return json(req, { error: { code: profile?.blocked ? 'ACCOUNT_BLOCKED' : 'NO_SESSION', message: 'Profile unavailable' } }, 401, { 'Set-Cookie': clearRefreshCookie() });
  return json(req, { accessToken: data.session.access_token, profile }, 200, { 'Set-Cookie': await serializeRefreshCookie(data.session.refresh_token) });
}

async function logout(req: Request) {
  return json(req, { ok: true }, 200, { 'Set-Cookie': clearRefreshCookie() });
}

async function logoutAll(req: Request) {
  const user = await userFromRequest(req);
  const raw = (req.headers.get('authorization') || '').slice(7);
  try { await admin.auth.admin.signOut(raw, 'global'); } catch { /* token expiry still protects */ }
  void user;
  return json(req, { ok: true }, 200, { 'Set-Cookie': clearRefreshCookie() });
}

async function deleteAccount(req: Request) {
  const user = await userFromRequest(req);
  const userClient = userClientFromRequest(req);
  const { error: scrubError } = await userClient.rpc('anonymize_my_account');
  if (scrubError) throw scrubError;
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, true);
  if (deleteError) console.error('[auth-delete]', deleteError.message);
  return json(req, { ok: true, anonymized: true }, 200, { 'Set-Cookie': clearRefreshCookie() });
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  try {
    assertOrigin(req);
    const action = new URL(req.url).pathname.split('/').filter(Boolean).pop();
    if (action === 'send-otp' && req.method === 'POST') return await sendOtp(req);
    if (action === 'verify-otp' && req.method === 'POST') return await verifyOtp(req);
    if (action === 'refresh' && req.method === 'POST') return await refresh(req);
    if (action === 'logout' && req.method === 'POST') return await logout(req);
    if (action === 'logout-all' && req.method === 'POST') return await logoutAll(req);
    if (action === 'delete-account' && req.method === 'POST') return await deleteAccount(req);
    return error(req, 'Not found', 404, 'NOT_FOUND');
  } catch (err) {
    return handleError(req, err);
  }
});
