import { env } from './env.ts';

const encoder = new TextEncoder();
const COOKIE = 'spotearn_refresh';

async function hmac(value: string) {
  if (env.appOrigin.startsWith('https://') && !env.cookieSecret) throw new Error('AUTH_COOKIE_SECRET is required in production');
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.cookieSecret || 'local-development-cookie-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function serializeRefreshCookie(refreshToken: string) {
  const signature = await hmac(refreshToken);
  const value = encodeURIComponent(`${refreshToken}.${signature}`);
  const maxAge = 60 * 60 * 24 * 30;
  return `${COOKIE}=${value}; Path=/api/auth; HttpOnly; ${env.secureCookies ? 'Secure; ' : ''}SameSite=Strict; Max-Age=${maxAge}`;
}

export function clearRefreshCookie() {
  return `${COOKIE}=; Path=/api/auth; HttpOnly; ${env.secureCookies ? 'Secure; ' : ''}SameSite=Strict; Max-Age=0`;
}

export function readCookie(req: Request, name = COOKIE) {
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

export async function verifiedRefreshToken(req: Request) {
  const raw = readCookie(req);
  if (!raw) return '';
  const split = raw.lastIndexOf('.');
  if (split <= 0) return '';
  const token = raw.slice(0, split);
  const signature = raw.slice(split + 1);
  const expected = await hmac(token);
  if (signature.length !== expected.length) return '';
  let mismatch = 0;
  for (let i = 0; i < signature.length; i++) mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  return mismatch === 0 ? token : '';
}
