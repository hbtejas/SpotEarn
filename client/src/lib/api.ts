import axios, { AxiosError, AxiosHeaders } from 'axios';

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '';

export const api = axios.create({ baseURL: `${API_BASE}/api`, timeout: 20000 });

function clearSession() {
  localStorage.removeItem('spotearn_token');
  localStorage.removeItem('spotearn_refresh_token');
  localStorage.removeItem('spotearn_user');
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('spotearn_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const method = String(config.method || 'get').toLowerCase();
  if ((method === 'post' || method === 'patch') && String(config.url || '').startsWith('/bookings') && !config.headers['Idempotency-Key']) {
    config.headers['Idempotency-Key'] = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem('spotearn_refresh_token');
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = axios.post(`${API_BASE}/api/auth/refresh`, { refreshToken })
      .then(({ data }) => {
        localStorage.setItem('spotearn_token', data.token);
        if (data.refreshToken) localStorage.setItem('spotearn_refresh_token', data.refreshToken);
        if (data.user) localStorage.setItem('spotearn_user', JSON.stringify(data.user));
        window.dispatchEvent(new CustomEvent('spotearn:token-refreshed', { detail: { token: data.token } }));
        return data.token as string;
      })
      .catch(() => {
        clearSession();
        window.dispatchEvent(new CustomEvent('spotearn:unauthorized'));
        return null;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    const status = error.response?.status;
    const url = String(original?.url || '');
    if (status === 401 && original && !original._retry && !url.includes('/auth/')) {
      original._retry = true;
      const token = await refreshAccessToken();
      if (token) {
        original.headers = AxiosHeaders.from(original.headers as any);
        original.headers.set('Authorization', `Bearer ${token}`);
        return api(original);
      }
    }
    if (status === 401) {
      clearSession();
      window.dispatchEvent(new CustomEvent('spotearn:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return error.response?.data?.error?.message || error.response?.data?.message || error.message || 'Something went wrong';
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}

export function getErrorCode(error: unknown): string {
  if (axios.isAxiosError(error)) return error.response?.data?.error?.code || '';
  return '';
}

export { refreshAccessToken };
