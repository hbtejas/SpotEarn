import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownUp, Bookmark, LocateFixed, SlidersHorizontal, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { ParkingMap } from '@/components/parking-map';
import { SpotCard } from '@/components/spot-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/empty-state';
import { QueryError } from '@/components/query-error';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { distanceKm } from '@/lib/format';
import { availabilityWindow, toLocalInputValue, useInventory } from '@/lib/inventory';
import { logSupabaseError } from '@/lib/supabase-errors';
import type { PublicSpot } from '@/lib/types';

const filterKeys = ['availableOnly', 'covered', 'openOnly', 'cctv', 'ev', 'monthly'] as const;
type FilterKey = typeof filterKeys[number];

export default function SearchPage() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [vehicle, setVehicle] = useState(params.get('vehicle') || 'all');
  const [maxPrice, setMaxPrice] = useState(Math.min(500, Math.max(50, Number(params.get('max')) || 200)));
  const [sort, setSort] = useState<'distance' | 'price' | 'rating'>('distance');
  const [filters, setFilters] = useState<Record<FilterKey, boolean>>({ availableOnly: true, covered: false, openOnly: false, cctv: false, ev: false, monthly: false });
  const [startAt, setStartAt] = useState(() => {
    const saved = params.get('startAt');
    return saved && availabilityWindow(saved) ? saved : toLocalInputValue(new Date(Date.now() + 60 * 60_000));
  });
  const [page, setPage] = useState(1);
  const [center, setCenter] = useState<[number, number]>([12.9352, 77.6245]);
  const [selected, setSelected] = useState<string | null>(null);
  const inventory = useInventory(startAt);
  const timeInvalid = !availabilityWindow(startAt);
  const realtimeLabel = !inventory.realtimeStatus || inventory.realtimeStatus === 'unavailable' ? t('liveDisconnected')
    : inventory.realtimeStatus === 'subscribed' ? t('liveConnected') : t('liveConnecting');

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (inventory.data || []).filter((spot) => {
      if (text && !`${spot.title} ${spot.area} ${spot.building_name || ''}`.toLowerCase().includes(text)) return false;
      if (vehicle !== 'all' && !spot.vehicle_types.includes(vehicle)) return false;
      if (Number(spot.price_per_hour_paise) > maxPrice * 100) return false;
      const coveredSpot = spot.amenities.some((item) => /\bcovered\b/i.test(item) && !/\buncovered\b/i.test(item));
      if (filters.covered && !coveredSpot) return false;
      if (filters.openOnly && coveredSpot) return false;
      if (filters.cctv && !spot.amenities.some((item) => item.toLowerCase().includes('cctv'))) return false;
      if (filters.ev && !spot.amenities.some((item) => item.toLowerCase().includes('ev'))) return false;
      if (filters.monthly && !spot.price_per_month_paise) return false;
      if (filters.availableOnly && spot.is_available === false) return false;
      return true;
    }).map((spot) => ({ ...spot, distance_km: distanceKm(center, [Number(spot.lat), Number(spot.lng)]) }))
      .sort((a, b) => sort === 'price' ? Number(a.price_per_hour_paise) - Number(b.price_per_hour_paise)
        : sort === 'rating' ? Number(b.rating) - Number(a.rating) : Number(a.distance_km) - Number(b.distance_km));
  }, [inventory.data, query, vehicle, maxPrice, filters, center, sort]);

  const visible = filtered.slice(0, page * 20);

  useEffect(() => { setPage(1); }, [startAt, query, vehicle, maxPrice, filters, sort]);
  useEffect(() => { setSelected(null); }, [startAt]);

  const applyFilters = () => {
    if (timeInvalid) { toast.error(t('dateTimeInvalid')); return; }
    const next = new URLSearchParams(params);
    if (query.trim()) next.set('q', query.trim()); else next.delete('q');
    if (vehicle !== 'all') next.set('vehicle', vehicle); else next.delete('vehicle');
    next.set('max', String(maxPrice));
    next.set('startAt', startAt);
    setParams(next, { replace: true });
    setPage(1);
  };

  const locate = () => {
    if (!navigator.geolocation) return toast.error(t('locationUnavailable'));
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (coords.latitude < 12.70 || coords.latitude > 13.25 || coords.longitude < 77.35 || coords.longitude > 77.90) return toast.error(t('bengaluruOnly'));
      setCenter([coords.latitude, coords.longitude]);
    }, () => toast.error('Allow location access to search nearby.'), { timeout: 10_000, maximumAge: 60_000 });
  };

  const saveSearch = async () => {
    if (!profile) return toast.error(t('signInToSaveSearch'));
    const { error } = await supabase.from('saved_searches').insert({
      user_id: profile.id,
      label: query || `${center[0].toFixed(2)}, ${center[1].toFixed(2)}`,
      filters: { q: query || null, city: 'Bengaluru', vehicleType: vehicle === 'all' ? null : vehicle, maxPrice, ...filters, startAt },
    });
    if (error) { logSupabaseError('save-search', error); return toast.error('Could not save this search. Please try again.'); }
    toast.success(t('savedSearchSuccess'));
  };

  const toggleFilter = (key: FilterKey, value: boolean) => setFilters((current) => ({ ...current, [key]: value, ...(key === 'covered' && value ? { openOnly: false } : {}), ...(key === 'openOnly' && value ? { covered: false } : {}) }));
  const resetFilters = () => {
    setQuery(''); setVehicle('all'); setMaxPrice(500); setSort('distance');
    setFilters({ availableOnly: true, covered: false, openOnly: false, cctv: false, ev: false, monthly: false });
    setStartAt(toLocalInputValue(new Date(Date.now() + 3_600_000))); setParams({}, { replace: true });
  };
  const selectSpot = (spot: PublicSpot, fromMap: boolean) => {
    setSelected(spot.id);
    if (fromMap) document.getElementById(`spot-${spot.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    else setCenter([Number(spot.lat), Number(spot.lng)]);
  };

  const filterContent = (
    <div className="space-y-5">
      <div><Label htmlFor="vehicle-filter">{t('vehicle')}</Label><Select id="vehicle-filter" value={vehicle} onChange={(event) => setVehicle(event.target.value)}>{['all', 'bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'].map((item) => <option key={item} value={item}>{item === 'all' ? t('allVehicles') : t(item)}</option>)}</Select></div>
      <div><Label htmlFor="sort-spots">{t('sortBy')}</Label><Select id="sort-spots" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="distance">{t('nearestFirst')}</option><option value="price">{t('lowestPrice')}</option><option value="rating">{t('topRated')}</option></Select></div>
      <div><div className="mb-2 flex justify-between text-xs"><Label>{t('maxPrice')}</Label><strong>₹{maxPrice}/hr</strong></div><Slider min={50} max={500} step={10} value={[maxPrice]} onValueChange={(value) => setMaxPrice(value[0] || 200)} aria-label={t('maxPrice')} /></div>
      <fieldset><legend className="mb-2 text-xs font-bold">{t('filters')}</legend><div className="grid grid-cols-2 gap-2">
        {filterKeys.map((key) => <button key={key} type="button" onClick={() => toggleFilter(key, !filters[key])} className={`min-h-[44px] rounded-md border px-3 text-xs font-bold ${filters[key] ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-secondary text-muted-foreground'}`} aria-pressed={filters[key]} title={key === 'covered' ? t('coveredDescription') : key === 'openOnly' ? t('openDescription') : undefined}>{t(key === 'availableOnly' ? 'availableNow' : key === 'monthly' ? 'monthlyOnly' : key === 'cctv' ? 'cctv' : key === 'ev' ? 'evCharging' : key === 'openOnly' ? 'open' : key)}</button>)}
      </div></fieldset>
      <Button className="w-full" onClick={applyFilters} disabled={timeInvalid}>{t('apply')}</Button>
    </div>
  );

  return (
    <AppShell>
      <div className="grid gap-5 lg:grid-cols-[1.05fr_.95fr]">
        <section className="order-2 space-y-4 lg:order-1">
          <div className="flex items-end justify-between gap-3">
            <div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">{t('bengaluruOnly')}</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">{t('searchResults')}</h1><p className="mt-1 text-xs text-muted-foreground" aria-live="polite">{inventory.isFetching ? t('updating') : t('liveSpotsCount', { n: filtered.length })}</p></div>
            <Button size="sm" variant="outline" onClick={saveSearch} aria-label={t('searchAlerts')}><Bookmark size={15} /><span className="hidden sm:inline">{t('save')}</span></Button>
          </div>
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); applyFilters(); }}>
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('searchAreaPlaceholder')} aria-label="Search area" />
            <Button variant="secondary" size="icon" type="button" onClick={locate} aria-label={t('useMyLocation')}><LocateFixed size={18} /></Button>
            <Sheet><SheetTrigger asChild><Button variant="secondary" size="icon" type="button" aria-label={t('filters')}><SlidersHorizontal size={18} /></Button></SheetTrigger><SheetContent side="bottom"><SheetTitle className="mb-5 text-lg font-extrabold">{t('filters')}</SheetTitle>{filterContent}</SheetContent></Sheet>
            <Button type="submit">{t('searchParking')}</Button>
          </form>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-[210px] flex-1"><Label htmlFor="search-availability-time" className="text-[10px]">{t('availableAt')}</Label><Input id="search-availability-time" type="datetime-local" value={startAt} min={toLocalInputValue(new Date())} onChange={(event) => setStartAt(event.target.value)} aria-invalid={timeInvalid} aria-describedby={timeInvalid ? 'time-error-inline' : undefined} className="mt-1 h-10 text-xs" /></div>
              <div className="flex items-center gap-2 pb-1 text-[10px] font-semibold text-muted-foreground"><span className={`h-2 w-2 rounded-full ${inventory.realtimeStatus === 'subscribed' ? 'bg-success' : 'bg-warning'}`} />{realtimeLabel}</div>
            </div>
            {timeInvalid && <p id="time-error-inline" className="mt-2 text-xs text-danger">{t('dateTimeInvalid')}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground"><span className="rounded-pill bg-secondary px-3 py-1">{t('bengaluruOnly')}</span><span className="rounded-pill bg-secondary px-3 py-1">{t('pricesInRs')}</span><button type="button" onClick={resetFilters} className="inline-flex min-h-8 items-center gap-1 text-primary"><X size={12} />{t('clearFilters')}</button></div>
          {inventory.isLoading && !timeInvalid && <div className="grid gap-3 sm:grid-cols-2" aria-label={t('loading')}>{[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-64 rounded-xl" />)}</div>}
          {!inventory.isLoading && (inventory.error || inventory.configError) && <QueryError error={inventory.error} configError={inventory.configError} onRetry={() => void inventory.refetch()} retrying={inventory.isFetching} />}
          {timeInvalid && <p role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">{t('dateTimeInvalid')}</p>}
          {!inventory.isLoading && !inventory.error && !inventory.configError && !timeInvalid && visible.length === 0 && <EmptyState title={t('noSpots')} body={t('widerFilters')} action={<Button variant="outline" onClick={saveSearch}>{t('save')}</Button>} />} 
          <div className="grid gap-3 sm:grid-cols-2">{visible.map((spot) => <div key={spot.id} id={`spot-${spot.id}`} onClick={() => selectSpot(spot, false)}><SpotCard spot={spot} featured={selected === spot.id} /></div>)}</div>
          {visible.length < filtered.length && <Button variant="outline" className="w-full" onClick={() => setPage((value) => value + 1)}>Load more</Button>}
        </section>
        <section className="order-1 lg:sticky lg:top-20 lg:order-2 lg:h-[calc(100dvh-120px)]" aria-label="Bengaluru parking map">
          <div className="mb-2 flex items-center justify-between gap-2"><p className="flex flex-wrap items-center gap-2 text-xs font-bold">{t('liveMap')}<span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground"><ArrowDownUp size={11} />{realtimeLabel}</span></p><span className="text-[10px] text-muted-foreground">OpenStreetMap</span></div>
          {inventory.data?.length ? <ParkingMap spots={visible} center={center} selectedId={selected} height="60dvh" onSelect={(spot) => selectSpot(spot, true)} /> : <div className="grid h-[45dvh] place-items-center rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground lg:h-full">{inventory.isLoading ? t('loading') : timeInvalid ? t('dateTimeInvalid') : inventory.error || inventory.configError ? t('inventoryMapUnavailable') : t('noSpots')}</div>}
        </section>
      </div>
    </AppShell>
  );
}
