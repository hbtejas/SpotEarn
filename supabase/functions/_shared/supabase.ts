import { createClient } from 'npm:@supabase/supabase-js@2';
import { env } from './env.ts';

export const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
export const anon = createClient(env.supabaseUrl, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

export async function userFromRequest(req: Request) {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw Object.assign(new Error('Authentication required'), { status: 401, code: 'UNAUTHORIZED' });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw Object.assign(new Error('Invalid or expired token'), { status: 401, code: 'UNAUTHORIZED' });
  const { data: profile, error: profileError } = await admin.from('profiles').select('blocked').eq('id', data.user.id).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.blocked) throw Object.assign(new Error('Account blocked'), { status: 403, code: 'ACCOUNT_BLOCKED' });
  return data.user;
}

export function userClientFromRequest(req: Request) {
  const authorization = req.headers.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) throw Object.assign(new Error('Authentication required'), { status: 401, code: 'UNAUTHORIZED' });
  return createClient(env.supabaseUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export async function profileFor(userId: string) {
  const { data, error } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}
