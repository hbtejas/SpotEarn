import axios from 'axios';

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '';

export const api = axios.create({ baseURL: `${API_BASE}/api`, timeout: 20000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('spotearn_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('spotearn_token');
      localStorage.removeItem('spotearn_user');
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
