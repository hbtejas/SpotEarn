import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../lib/types';

interface AuthState {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User, refreshToken?: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
}

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function readInitialUser(): User | null {
  try { const raw = localStorage.getItem('spotearn_user'); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: read('spotearn_token'),
      user: readInitialUser(),
      setAuth: (token, user) => {
        localStorage.setItem('spotearn_token', token);
        localStorage.setItem('spotearn_user', JSON.stringify(user));
        localStorage.removeItem('spotearn_refresh_token');
        set({ token, user });
      },
      setUser: (user) => { localStorage.setItem('spotearn_user', JSON.stringify(user)); set({ user }); },
      logout: () => {
        localStorage.removeItem('spotearn_token');
        localStorage.removeItem('spotearn_refresh_token');
        localStorage.removeItem('spotearn_user');
        set({ token: null, user: null });
      },
    }),
    { name: 'spotearn-auth' }
  )
);
