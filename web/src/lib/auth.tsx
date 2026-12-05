import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { publicApi, refreshSession } from './api';
import { getAccessToken, setAccessToken } from './session';

export type Role = 'driver' | 'host' | 'guard' | 'admin' | 'gov';

export interface Profile {
  id: string;
  name: string;
  phone: string;
  role: Role;
  vehicle_number?: string | null;
  vehicle_type?: string | null;
  wallet_balance_paise: number;
  rating: number;
  is_verified: boolean;
  blocked?: boolean;
  building_id?: string | null;
  avatar_url?: string | null;
}

interface AuthContextValue {
  profile: Profile | null;
  loading: boolean;
  isAuthenticated: boolean;
  sendOtp: (phone: string) => Promise<any>;
  verifyOtp: (phone: string, token: string, name?: string, role?: Role) => Promise<Profile>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
  updateProfile: (patch: Partial<Profile>) => Promise<Profile>;
}

const AuthContext = createContext<AuthContextValue>(null as any);

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshTimer = useRef<number | null>(null);

  const applyToken = useCallback((token: string | null) => {
    setAccessToken(token);
    supabase.realtime.setAuth(token || undefined);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await refreshSession();
      applyToken(data.accessToken);
      const next = data.profile || (await loadProfile(data.accessToken));
      setProfile(next);
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(() => { refresh().catch(() => {}); }, 50 * 60 * 1000);
      return next;
    } catch {
      applyToken(null);
      setProfile(null);
      return null;
    }
  }, [applyToken]);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
    return () => { if (refreshTimer.current) window.clearTimeout(refreshTimer.current); };
  }, []);

  const sendOtp = useCallback(async (phone: string) => publicApi('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone: normalizePhone(phone) }) }), []);

  const verifyOtp = useCallback(async (phone: string, token: string, name?: string, role: Role = 'driver') => {
    const data = await publicApi('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: normalizePhone(phone), token, name, role }) });
    applyToken(data.accessToken);
    const next = data.profile || (await loadProfile(data.accessToken));
    setProfile(next);
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => { refresh().catch(() => {}); }, 50 * 60 * 1000);
    return next;
  }, [applyToken, refresh]);

  const logout = useCallback(async () => {
    await publicApi('/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    applyToken(null);
    setProfile(null);
  }, [applyToken]);

  const logoutAll = useCallback(async () => {
    await publicApi('/auth/logout-all', { method: 'POST', body: '{}' });
    applyToken(null);
    setProfile(null);
  }, [applyToken]);

  const deleteAccount = useCallback(async () => {
    await publicApi('/auth/delete-account', { method: 'POST', body: '{}' });
    applyToken(null);
    setProfile(null);
  }, [applyToken]);

  const updateProfile = useCallback(async (patch: Partial<Profile>) => {
    const id = profile?.id;
    if (!id) throw new Error('Not signed in');
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', id).select('*').single();
    if (error) throw error;
    setProfile(data as Profile);
    return data as Profile;
  }, [profile?.id]);

  const value = useMemo(() => ({
    profile,
    loading,
    isAuthenticated: Boolean(profile && getAccessToken()),
    sendOtp,
    verifyOtp,
    logout,
    logoutAll,
    deleteAccount,
    refreshProfile: async () => {
      const next = await loadProfile(getAccessToken());
      if (next) setProfile(next);
      return next;
    },
    updateProfile,
  }), [profile, loading, sendOtp, verifyOtp, logout, logoutAll, deleteAccount, updateProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

async function loadProfile(token: string | null): Promise<Profile> {
  if (!token) throw new Error('Not signed in');
  const { data, error } = await supabase.from('profiles').select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Profile not found');
  return data as Profile;
}

export function useAuth() {
  return useContext(AuthContext);
}
