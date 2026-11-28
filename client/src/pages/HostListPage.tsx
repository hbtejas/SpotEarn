import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { Building2, CalendarClock, ChevronRight, Clock, Edit3, ListPlus, Plus, Power, Wallet } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useSocketEvent } from '../lib/socket';
import { INR, timeLabel } from '../lib/format';
import { PageTransition, StatusBadge, CountUp } from '../components/common';
import { Button, Card, EmptyState, Spinner, Switch } from '../components/ui';
import type { Spot } from '../lib/types';

export default function HostListPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['my-spots'],
    queryFn: async () => (await api.get('/spots/my')).data,
  });
  const spots: Spot[] = data || [];

  useSocketEvent<any>('spot_booked', () => { qc.invalidateQueries({ queryKey: ['my-spots'] }); });
  useSocketEvent<any>('spot_listed', () => qc.invalidateQueries({ queryKey: ['my-spots'] }));
  useSocketEvent<any>('spot_unlisted', () => qc.invalidateQueries({ queryKey: ['my-spots'] }));

  const toggle = async (spot: Spot, value: boolean) => {
    setBusyId(spot._id);
    qc.setQueryData<Spot[]>(['my-spots'], (old) => old?.map((s) => s._id === spot._id ? { ...s, isListed: value } : s));
    try {
      await api.patch(`/spots/${spot._id}/toggle`, { isListed: value });
      toast.success(value ? 'Spot is now live on the map' : 'Spot paused for new bookings');
      qc.invalidateQueries({ queryKey: ['my-spots'] });
    } catch (err) {
      toast.error(getErrorMessage(err));
      refetch();
    } finally { setBusyId(null); }
  };

  const monthlyTotal = spots.reduce((sum, s) => sum + (s.todayBookings || []).reduce((x, b: any) => x + (b.hostEarning || 0), 0), 0);

  return (
    <PageTransition>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow text-accent">{t('hostDashboard')}</p>
          <h1 className="section-title mt-2">{t('mySpots')}</h1>
          <p className="mt-2 text-[15px] text-ink-2">Flip the switch to make a spot bookable instantly.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/app/host/bulk"><Button variant="secondary" size="sm"><Building2 size={15} aria-hidden="true" /> {t('bulkMode')}</Button></Link>
          <Link to="/app/host/add"><Button size="sm"><Plus size={15} aria-hidden="true" /> {t('addSpot')}</Button></Link>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Card className="p-5"><p className="text-[10px] font-bold text-ink-2">Live spots</p><p className="mt-2 font-display text-[32px] font-bold leading-none">{spots.filter((spot) => spot.isListed).length}<span className="ml-1 text-sm font-normal text-ink-2">/ {spots.length}</span></p></Card>
        <Card className="p-5"><p className="text-[10px] font-bold text-ink-2">Today's bookings</p><p className="mt-2 font-display text-[32px] font-bold leading-none">{spots.reduce((sum, spot) => sum + (spot.todayBookings?.length || 0), 0)}</p></Card>
        <Card className="border-accent bg-tint p-5">
          <p className="text-[10px] font-bold text-ink-2">Today's host earnings</p>
          <div className="mt-2 font-display text-[32px] font-bold leading-none text-black"><CountUp value={monthlyTotal} /></div>
        </Card>
      </div>

      {isLoading && <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>}
      {!isLoading && spots.length === 0 && (
        <EmptyState icon={<ListPlus size={28} />} title={t('noSpotsHost')} body="Add a slot, set your price and go live in under a minute." action={<Link to="/app/host/add"><Button>{t('addSpot')}</Button></Link>} />
      )}

      <div className="space-y-3">
        {spots.map((spot, i) => (
          <motion.div key={spot._id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Card className="p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="h-24 w-full shrink-0 overflow-hidden rounded-xl bg-tint sm:w-32">
                  {spot.photos?.[0] ? <img src={spot.photos[0]} alt={spot.title} className="editorial-image h-full w-full object-cover" /> : <div className="grid h-full place-items-center font-display text-3xl font-bold text-accent/30">P</div>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-display text-[15px] font-bold">{spot.title}</p>
                    {spot.isBulk && <span className="chip border-black bg-black py-0.5 text-on-dark">Bulk · {spot.capacity}</span>}
                    <span className={`chip py-0.5 ${spot.isListed ? 'border-accent bg-accent text-black' : 'border-black bg-surface text-black'}`}>{spot.isListed ? t('listed') : t('notListed')}</span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-ink-2">{spot.buildingName || spot.address} · Slot {spot.slotNo || '—'}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-2">
                    <span className="font-bold text-black">{INR(spot.pricePerHour)}/hour</span>
                    {spot.pricePerMonth && <span>{INR(spot.pricePerMonth)}/month</span>}
                    <span className="flex items-center gap-1"><CalendarClock size={11} aria-hidden="true" /> {spot.autoSchedule?.start}–{spot.autoSchedule?.end}</span>
                    <span className="flex items-center gap-1"><Clock size={11} aria-hidden="true" /> {(spot.todayBookings || []).length} today</span>
                  </div>
                </div>
                <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:items-end">
                  <Switch checked={spot.isListed} onChange={(value) => toggle(spot, value)} labels={[t('notListed'), t('listed')]} disabled={busyId === spot._id} />
                  <div className="flex gap-1">
                    <button onClick={() => navigate(`/app/spot/${spot._id}`)} className="grid h-10 w-10 place-items-center rounded-xl text-ink-2 hover:bg-tint hover:text-black" aria-label={t('view')}><ChevronRight size={16} aria-hidden="true" /></button>
                    <button onClick={() => navigate(`/app/host/edit/${spot._id}`)} className="grid h-10 w-10 place-items-center rounded-xl text-ink-2 hover:bg-tint hover:text-black" aria-label={t('edit')}><Edit3 size={16} aria-hidden="true" /></button>
                  </div>
                </div>
              </div>
              {(spot.todayBookings || []).length > 0 && (
                <div className="mt-4 rounded-xl border border-line-soft p-3">
                  <p className="mb-2 text-[10px] font-bold text-ink-2">{t('todayTimeline')}</p>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto">
                    {spot.todayBookings!.map((booking) => (
                      <Link key={booking._id} to={`/app/booking/${booking._id}`} className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-2 text-[11px] hover:border-black">
                        <span className="font-bold">{timeLabel(booking.startTime)}–{timeLabel(booking.endTime)}</span>
                        <span className="ml-2"><StatusBadge status={booking.status} /></span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </motion.div>
        ))}
      </div>

      <Card className="mt-5 flex flex-wrap items-center justify-between gap-4 border-accent bg-tint p-5">
        <div className="flex items-center gap-3"><Wallet className="text-accent" size={20} aria-hidden="true" /><div><p className="font-display text-[13px] font-bold">{t('earningsThisMonth')}</p><p className="mt-0.5 text-[11px] text-ink-2">Chart, payouts and transaction history</p></div></div>
        <Link to="/app/earnings"><Button size="sm" variant="secondary">Open earnings</Button></Link>
      </Card>
    </PageTransition>
  );
}
