import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, supabaseConfigError } from './supabase';
import { logSupabaseError } from './supabase-errors';
import type { PublicSpot } from './types';

export const SPOT_FIELDS = 'id,host_id,title,city,area,lat,lng,photos,building_name,vehicle_types,price_per_hour_paise,price_per_day_paise,price_per_month_paise,amenities,is_listed,rating,review_count,capacity,host_name';

export function toLocalInputValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function availabilityWindow(value: string, durationMinutes = 60) {
  const start = new Date(value);
  if (!value || Number.isNaN(start.getTime()) || start.getTime() < Date.now() - 60_000) return null;
  if (start.getTime() - Date.now() > 31 * 24 * 60 * 60_000) return null;
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return { start: start.toISOString(), end: end.toISOString() };
}

export async function fetchInventory(value: string): Promise<PublicSpot[]> {
  const window = availabilityWindow(value);
  if (!window) throw new Error('Choose a valid start time in the future.');
  const [spotsResult, availabilityResult] = await Promise.all([
    supabase.from('public_spots').select(SPOT_FIELDS).eq('city', 'Bengaluru').eq('is_listed', true).order('rating', { ascending: false }).limit(100),
    supabase.rpc('available_spots', { p_start: window.start, p_end: window.end }),
  ]);
  if (spotsResult.error) throw spotsResult.error;
  if (availabilityResult.error) throw availabilityResult.error;

  const availability = new Map<string, { available_slots: number; is_available: boolean }>((availabilityResult.data || []).map((row: { spot_id: string; available_slots: number; is_available: boolean }) => [String(row.spot_id), row]));
  return ((spotsResult.data || []) as PublicSpot[]).map((spot) => {
    const state = availability.get(spot.id);
    return { ...spot, available_slots: state ? Number(state.available_slots) : 0, is_available: Boolean(state?.is_available) };
  });
}

export type RealtimeStatus = 'connecting' | 'subscribed' | 'disconnected' | 'unavailable';

export function useInventoryRealtime(queryKey: readonly unknown[]) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>(supabaseConfigError ? 'unavailable' : 'connecting');

  useEffect(() => {
    if (supabaseConfigError) { setStatus('unavailable'); return; }
    let active = true;
    let refreshTimer: number | undefined;
    const channel = supabase.channel(`inventory:${String(queryKey[1] || 'public')}`, { config: { presence: { enabled: false } } });
    const scheduleRefresh = () => {
      if (!active || refreshTimer) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined;
        void queryClient.invalidateQueries({ queryKey, exact: true });
      }, 500);
    };
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'public_spot_signals' }, scheduleRefresh);
    channel.subscribe((next) => {
      if (!active) return;
      setStatus(next === 'SUBSCRIBED' ? 'subscribed' : next === 'CHANNEL_ERROR' || next === 'TIMED_OUT' || next === 'CLOSED' ? 'disconnected' : 'connecting');
      if (next === 'SUBSCRIBED') scheduleRefresh();
    });
    return () => {
      active = false;
      if (refreshTimer) window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, String(queryKey[0]), String(queryKey[1])]);

  return status;
}

export function useInventory(startAt: string | null) {
  const window = availabilityWindow(startAt || toLocalInputValue(new Date()));
  const queryKey = ['inventory', window?.start || 'now'] as const;
  const realtimeStatus = useInventoryRealtime(queryKey);
  const query = useQuery({
    queryKey,
    queryFn: () => fetchInventory(window?.start || new Date().toISOString()),
    enabled: Boolean(window) && !supabaseConfigError,
    staleTime: 30_000,
    gcTime: 120_000,
    refetchOnWindowFocus: true,
    refetchInterval: () => realtimeStatus === 'subscribed' ? false : 60_000,
  });
  return { ...query, realtimeStatus, configError: supabaseConfigError };
}
