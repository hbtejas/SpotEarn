import { createClient } from '@supabase/supabase-js';
import { getAccessToken } from './session';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

function jwtProjectRef(key: string) {
  try {
    const encoded = key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    const payload = JSON.parse(atob(encoded + '='.repeat((4 - encoded.length % 4) % 4)));
    return typeof payload.ref === 'string' ? payload.ref : null;
  } catch { return null; }
}

const urlRef = (() => { try { return new URL(url).hostname.split('.')[0]; } catch { return null; } })();
const keyRef = jwtProjectRef(anonKey || '');
export const supabaseConfigError = !url || !anonKey
  ? 'Supabase URL and publishable key are required.'
  : keyRef && urlRef && keyRef !== urlRef
    ? 'Supabase URL and publishable key belong to different projects.'
    : null;

if (supabaseConfigError) console.error('[supabase-config]', supabaseConfigError);

export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'public-anon-key', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  accessToken: async () => getAccessToken() || null,
  realtime: { params: { eventsPerSecond: 5 } },
});

export const PHOTO_BUCKET = 'spot-photos';
export const FUNCTION_API = (import.meta.env.VITE_API_BASE as string | undefined) || '/api';
