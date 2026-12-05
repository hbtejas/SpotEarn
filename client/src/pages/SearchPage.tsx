import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Map, List, SlidersHorizontal, LocateFixed, Search as SearchIcon, X, Loader2, ArrowDownUp, CalendarDays, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../store/auth';
import { useI18n } from '../lib/i18n';
import { useSocketEvent, getSocket } from '../lib/socket';
import { PageTransition, SpotCard } from '../components/common';
import { SpotMap } from '../components/maps';
import { Button, Card, EmptyState, Input, Modal, Range, Select, Skeleton } from '../components/ui';
import { cn } from '../lib/cn';
import type { Spot, VehicleType } from '../lib/types';

const CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9352, lng: 77.6245 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
};

export default function SearchPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();

  const initialCity = params.get('city') && CENTERS[params.get('city') as string] ? (params.get('city') as string) : 'Bengaluru';
  const initialQuery = params.get('q') || '';
  const initialVehicle = (params.get('vehicleType') as VehicleType) || '';

  const [city, setCity] = useState(initialCity);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [center, setCenter] = useState(CENTERS[initialCity]);
  const [radius, setRadius] = useState(initialQuery ? 15 : 8);
  const [q, setQ] = useState(initialQuery);
  const [vehicleType, setVehicleType] = useState<VehicleType | ''>(initialVehicle);
  const [covered, setCovered] = useState(false);
  const [cctv, setCctv] = useState(false);
  const [evCharging, setEv] = useState(false);
  const [maxPrice, setMaxPrice] = useState(80);
  const [availableNow, setAvailableNow] = useState(false);
  const [monthlyOnly, setMonthlyOnly] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [sort, setSort] = useState<'distance' | 'price' | 'rating'>('distance');
  const token = useAuth((state) => state.token);
  const [savingSearch, setSavingSearch] = useState(false);

  const saveSearch = async () => {
    if (!token) {
      toast.error('Log in to save this search.');
      return;
    }
    setSavingSearch(true);
    try {
      await api.post('/saved-searches', {
        label: q || `${city} parking`,
        city,
        q: q || undefined,
        maxPrice,
        vehicleType: vehicleType || undefined,
      });
      toast.success('Search saved. We will alert you when a match is listed.');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSavingSearch(false);
    }
  };

  const planDate = params.get('date') || '';
  const planTime = params.get('time') || '';
  const planHours = params.get('hours') || '';
  const hasPlan = !!(planDate && planTime);
  const planQuery = useMemo(() => {
    const next = new URLSearchParams();
    if (planDate) next.set('date', planDate);
    if (planTime) next.set('time', planTime);
    if (planHours) next.set('hours', planHours);
    return next.toString();
  }, [planDate, planTime, planHours]);

  useEffect(() => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('city', city);
      if (q) next.set('q', q); else next.delete('q');
      if (vehicleType) next.set('vehicleType', vehicleType); else next.delete('vehicleType');
      return next.toString() === previous.toString() ? previous : next;
    }, { replace: true });
  }, [city, q, vehicleType, setParams]);

  const queryParams = useMemo(() => ({
    lat: center.lat,
    lng: center.lng,
    radius,
    city,
    ...(q ? { q } : {}),
    ...(vehicleType ? { vehicleType } : {}),
    ...(covered ? { covered: 'true' } : {}),
    ...(cctv ? { cctv: 'true' } : {}),
    ...(evCharging ? { evCharging: 'true' } : {}),
    ...(maxPrice < 80 ? { maxPrice } : {}),
    ...(availableNow ? { availableNow: 'true' } : {}),
    ...(monthlyOnly ? { monthlyOnly: 'true' } : {}),
  }), [center, radius, city, q, vehicleType, covered, cctv, evCharging, maxPrice, availableNow, monthlyOnly]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['nearby', queryParams],
    queryFn: async () => (await api.get('/spots/nearby', { params: queryParams })).data,
  });

  const spots: Spot[] = useMemo(() => {
    const list = [...(data?.spots || [])];
    if (sort === 'price') list.sort((a, b) => a.pricePerHour - b.pricePerHour);
    else if (sort === 'rating') list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    else list.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    return list;
  }, [data, sort]);

  const removeSpot = (spotId: string) => {
    qc.setQueriesData<any>({ queryKey: ['nearby'] }, (old: any) => {
      if (!old?.spots) return old;
      return { ...old, spots: old.spots.filter((spot: Spot) => spot._id !== spotId) };
    });
  };

  useSocketEvent<any>('spot_booked', (booking) => { if (booking.spotId) removeSpot(String(booking.spotId)); });
  useSocketEvent<any>('spot_unlisted', (spot) => { if (spot?._id) removeSpot(spot._id); });
  useSocketEvent<any>('booking_cancelled', (booking) => { if (booking.spotId) { removeSpot(String(booking.spotId)); qc.invalidateQueries({ queryKey: ['nearby'] }); } });
  useSocketEvent<any>('spot_listed', () => qc.invalidateQueries({ queryKey: ['nearby'] }));
  useSocketEvent<any>('price_changed', () => qc.invalidateQueries({ queryKey: ['nearby'] }));

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    socket.emit('join-city', city);
    return () => { socket.emit('leave-city', city); };
  }, [city]);

  const nearMe = () => {
    if (!navigator.geolocation) { toast.error('Geolocation is not supported. Showing the city centre.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCenter({ lat: position.coords.latitude, lng: position.coords.longitude });
        setRadius(10);
        toast.success('Showing parking near you');
        setLocating(false);
      },
      () => {
        toast.error('Location permission denied. Using the city centre.');
        setLocating(false);
      }
    );
  };

  const resetFilters = () => {
    setVehicleType('');
    setCovered(false);
    setCctv(false);
    setEv(false);
    setMaxPrice(80);
    setAvailableNow(false);
    setMonthlyOnly(false);
    setRadius(8);
  };

  const activeFilters = [
    vehicleType && { key: 'vehicle', label: vehicleType, clear: () => setVehicleType('') },
    covered && { key: 'covered', label: t('covered'), clear: () => setCovered(false) },
    cctv && { key: 'cctv', label: 'CCTV', clear: () => setCctv(false) },
    evCharging && { key: 'ev', label: t('ev'), clear: () => setEv(false) },
    monthlyOnly && { key: 'monthly', label: t('monthlyOnly'), clear: () => setMonthlyOnly(false) },
    availableNow && { key: 'available', label: t('availableNow'), clear: () => setAvailableNow(false) },
  ].filter(Boolean) as { key: string; label: string; clear: () => void }[];

  const planLabel = hasPlan
    ? `Planning for ${new Date(`${planDate}T${planTime}:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} at ${planTime}${planHours ? ` · ${planHours} ${planHours === '1' ? 'hour' : 'hours'}` : ''}`
    : '';

  return (
    <PageTransition>
      <div className="space-y-5">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="eyebrow text-accent">Discover</p>
            <h1 className="section-title mt-2">{t('findSpot')}</h1>
            <p className="mt-2 text-[15px] text-ink-2" aria-live="polite">{spots.length} verified parking {spots.length === 1 ? 'spot' : 'spots'} in {city}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={city} onChange={(e) => { setCity(e.target.value); setCenter(CENTERS[e.target.value]); }} className="w-36" aria-label="City">
              <option>Bengaluru</option>
              <option>Mumbai</option>
            </Select>
            <Button variant="secondary" size="sm" onClick={nearMe} disabled={locating}>
              {locating ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <LocateFixed size={15} aria-hidden="true" />} {t('nearMe')}
            </Button>
          </div>
        </div>

        {hasPlan && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent bg-tint px-4 py-3">
            <p className="flex items-center gap-2 text-[13px] font-bold"><CalendarDays size={16} className="text-accent" aria-hidden="true" /> {planLabel}</p>
            <button onClick={() => { const next = new URLSearchParams(params); next.delete('date'); next.delete('time'); next.delete('hours'); setParams(next, { replace: true }); }} className="text-[11px] font-bold underline decoration-2 underline-offset-4">Clear planning</button>
          </div>
        )}

        <div className="sticky top-[72px] z-30 border-b border-line bg-canvas py-3 md:static md:border-0 md:bg-transparent md:p-0">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <SearchIcon size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" aria-hidden="true" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Koramangala, HSR, building…" className="pl-11 pr-10" aria-label="Search parking by locality or building" />
              {q && <button onClick={() => setQ('')} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-ink-2 hover:bg-tint hover:text-black" aria-label="Clear search"><X size={16} aria-hidden="true" /></button>}
            </div>
            <Button variant="secondary" className="shrink-0" onClick={() => setFilterOpen(true)} aria-label={`Filters${activeFilters.length ? `, ${activeFilters.length} active` : ''}`}>
              <SlidersHorizontal size={16} aria-hidden="true" /> <span className="hidden sm:inline">{t('filters')}</span>
              {activeFilters.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-2xl bg-accent px-1 font-display text-[10px] font-bold text-black">{activeFilters.length}</span>}
            </Button>
            <div className="flex shrink-0 items-center rounded-2xl border border-line bg-surface p-0.5">
              <button onClick={() => setView('list')} className={cn('grid h-10 w-10 place-items-center rounded-xl', view === 'list' ? 'bg-black text-on-dark' : 'text-ink-2')} aria-label="List view" aria-pressed={view === 'list'}><List size={17} aria-hidden="true" /></button>
              <button onClick={() => setView('map')} className={cn('grid h-10 w-10 place-items-center rounded-xl', view === 'map' ? 'bg-black text-on-dark' : 'text-ink-2')} aria-label="Map view" aria-pressed={view === 'map'}><Map size={17} aria-hidden="true" /></button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {activeFilters.map((filter) => (
              <button key={filter.key} onClick={filter.clear} className="chip border-accent bg-tint text-black">
                {filter.label} <X size={11} aria-hidden="true" />
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-[11px] font-bold text-ink-2">
            <ArrowDownUp size={13} aria-hidden="true" />
            <span className="sr-only">Sort results</span>
            <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="min-h-[40px] w-40 py-1.5 text-[12px]">
              <option value="distance">Nearest first</option>
              <option value="price">Lowest price</option>
              <option value="rating">Top rated</option>
            </Select>
          </label>
          <Button variant="secondary" size="sm" onClick={saveSearch} disabled={savingSearch} className="min-h-[40px]" aria-label="Save search">
            <Bookmark size={14} aria-hidden="true" /> <span className="hidden sm:inline">Save search</span>
          </Button>
        </div>

        {view === 'map' && (
          <SpotMap spots={spots} center={center} height="480px" />
        )}

        {isLoading && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-[360px]" />)}
          </div>
        )}

        {isError && (
          <Card className="p-8 text-center">
            <p className="font-display text-lg font-bold">Could not load parking</p>
            <p className="mt-2 text-[15px] text-ink-2">The server may still be starting. Try again in a moment.</p>
            <Button className="mt-4" size="sm" onClick={() => refetch()}>{t('retry')}</Button>
          </Card>
        )}

        {!isLoading && !isError && spots.length === 0 && (
          <EmptyState icon={<Map size={26} />} title={t('noSpots')} body="Try a wider radius or remove a filter." action={<Button size="sm" onClick={() => { resetFilters(); setQ(''); }}>Reset filters</Button>} />
        )}

        {!isLoading && view === 'list' && spots.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {spots.map((spot, index) => <SpotCard key={spot._id} spot={spot} index={index} query={planQuery} />)}
          </div>
        )}

        {!isLoading && view === 'map' && spots.length > 0 && (
          <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
            {spots.map((spot, index) => (
              <div key={spot._id} className="w-[300px] shrink-0 snap-start">
                <SpotCard spot={spot} index={index} query={planQuery} />
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 rounded-card border border-line bg-surface px-4 py-3 text-[11px] text-ink-2">
          <ShieldCheck size={14} className="text-accent" aria-hidden="true" /> Every listing is host-verified. Payments are held in escrow until checkout.
        </div>
      </div>

      <Modal open={filterOpen} onClose={() => setFilterOpen(false)} title={t('filters')}>
        <div className="space-y-5">
          <div>
            <label className="label" htmlFor="filter-vehicle">{t('vehicleType')}</label>
            <Select id="filter-vehicle" value={vehicleType} onChange={(e) => setVehicleType(e.target.value as VehicleType | '')}>
              <option value="">{t('all')}</option>
              {['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'].map((vehicle) => <option key={vehicle} value={vehicle}>{vehicle[0].toUpperCase() + vehicle.slice(1)}</option>)}
            </Select>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="label mb-0">{t('maxPrice')}</span><span className="font-display text-sm font-bold">₹{maxPrice}</span></div>
            <Range min={20} max={80} step={5} value={maxPrice} onChange={setMaxPrice} label="Maximum price per hour" />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="label mb-0">{t('radius')}</span><span className="font-display text-sm font-bold">{radius} km</span></div>
            <Range min={1} max={25} value={radius} onChange={setRadius} label="Search radius in kilometres" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: t('covered'), value: covered, set: setCovered },
              { label: 'CCTV', value: cctv, set: setCctv },
              { label: t('ev'), value: evCharging, set: setEv },
              { label: t('availableNow'), value: availableNow, set: setAvailableNow },
              { label: t('monthlyOnly'), value: monthlyOnly, set: setMonthlyOnly },
            ].map((filter) => (
              <button key={filter.label} onClick={() => filter.set(!filter.value)} aria-pressed={filter.value} className={cn('min-h-[48px] rounded-xl border px-3 text-left font-display text-[12px] font-bold', filter.value ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2')}>
                {filter.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={resetFilters}>{t('reset')}</Button>
            <Button className="flex-1" onClick={() => setFilterOpen(false)}>{t('apply')}</Button>
          </div>
        </div>
      </Modal>
    </PageTransition>
  );
}
