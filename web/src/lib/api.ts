import { FUNCTION_API } from './supabase';
import { getAccessToken, setAccessToken } from './session';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 500, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let refreshPromise: Promise<any> | null = null;

export async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${FUNCTION_API}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    }).then(async (response) => {
      if (!response.ok) {
        setAccessToken(null);
        throw new ApiError('Session expired', response.status, 'SESSION_EXPIRED');
      }
      const data = await response.json();
      if (data.accessToken) setAccessToken(data.accessToken);
      return data;
    }).finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function api(path: string, options: RequestInit & { retry?: boolean } = {}) {
  const { retry = true, headers, ...rest } = options;
  const token = getAccessToken();
  const response = await fetch(`${FUNCTION_API}${path}`, {
    ...rest,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });
  if (response.status === 401 && retry && !path.startsWith('/auth/')) {
    try {
      await refreshSession();
      return api(path, { ...options, retry: false });
    } catch {
      throw new ApiError('Please sign in again', 401, 'UNAUTHORIZED');
    }
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data?.error?.message || data?.message || 'Request failed', response.status, data?.error?.code || 'ERROR');
  return data;
}

export async function publicApi(path: string, options: RequestInit = {}) {
  return api(path, { ...options, retry: false });
}
