import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../lib/types';

interface AuthState {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: () => void;
}

function readInitialToken(): string | null {
  try { return localStorage.getItem('spotearn_token'); } catch { return null; }
}
function readInitialUser(): User | null {
  try { const raw = localStorage.getItem('spotearn_user'); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: readInitialToken(),
      user: readInitialUser(),
      setAuth: (token, user) => {
        localStorage.setItem('spotearn_token', token);
        localStorage.setItem('spotearn_user', JSON.stringify(user));
        set({ token, user });
      },
      setUser: (user) => { localStorage.setItem('spotearn_user', JSON.stringify(user)); set({ user }); },
      logout: () => {
        localStorage.removeItem('spotearn_token');
        localStorage.removeItem('spotearn_user');
        set({ token: null, user: null });
      },
    }),
    { name: 'spotearn-auth' }
  )
);
