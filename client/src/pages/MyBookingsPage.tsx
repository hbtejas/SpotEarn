import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { CalendarDays, ChevronRight, Clock, MapPin, QrCode } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useSocketEvent } from '../lib/socket';
import { INR, dateLabel, durationLabel, timeLabel } from '../lib/format';
import { PageTransition, StatusBadge } from '../components/common';
import { Button, Card, EmptyState, Spinner, Tabs } from '../components/ui';
import type { Booking, Spot } from '../lib/types';

function Countdown({ endTime }: { endTime: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  const mins = Math.max(0, Math.round((new Date(endTime).getTime() - now) / 60000));
  return <span>{mins > 0 ? durationLabel(mins) : 'ending now'}</span>;
}

export default function MyBookingsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState('active');

  const { data, isLoading } = useQuery({
    queryKey: ['bookings'],
    queryFn: async () => (await api.get('/bookings/my')).data,
  });
  useSocketEvent<any>('booking_status', () => qc.invalidateQueries({ queryKey: ['bookings'] }));
  useSocketEvent<any>('booking_cancelled', () => qc.invalidateQueries({ queryKey: ['bookings'] }));
  useSocketEvent<any>('booking_extended', () => qc.invalidateQueries({ queryKey: ['bookings'] }));

  const bookings: Booking[] = data?.bookings || [];
  const filtered = bookings.filter((b) => {
    if (tab === 'active') return ['checkedIn', 'confirmed'].includes(b.status);
    if (tab === 'upcoming') return b.status === 'confirmed' && new Date(b.startTime) > new Date();
    if (tab === 'past') return ['checkedOut', 'noShow'].includes(b.status);
    return b.status === 'cancelled';
  });

  return (
    <PageTransition>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-accent">Your parking</p>
          <h1 className="section-title mt-2">{t('myBookings')}</h1>
          <p className="mt-2 text-[15px] text-ink-2">Your parking passes, live and past.</p>
        </div>
        <Link to="/app/search"><Button size="sm" variant="secondary">Find parking</Button></Link>
      </div>
      <Tabs
        tabs={[{ id: 'active', label: t('active') }, { id: 'upcoming', label: t('upcoming') }, { id: 'past', label: t('past') }, { id: 'cancelled', label: t('cancelled') }]}
        active={tab}
        onChange={setTab}
      />
      <div className="mt-4 space-y-3">
        {isLoading && <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>}
        {!isLoading && filtered.length === 0 && (
          <EmptyState icon={<CalendarDays size={28} />} title={t('noBookings')} body="Book a nearby spot and your pass will appear here." action={<Button size="sm" onClick={() => navigate('/app/search')}>{t('findParking')}</Button>} />
        )}
        {filtered.map((b, i) => {
          const spot = typeof b.spotId === 'object' ? (b.spotId as Spot) : (b.spot as Spot | undefined);
          return (
            <motion.div key={b._id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link to={`/app/booking/${b._id}`} className="card card-hover flex items-center gap-3 p-3">
                <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-tint">
                  {spot?.photos?.[0] ? <img src={spot.photos[0]} alt={spot.title} className="editorial-image h-full w-full object-cover" /> : <QrCode className="text-accent" aria-hidden="true" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold">{spot?.title || 'Parking spot'}</p>
                    <StatusBadge status={b.status} />
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted"><MapPin size={11} /> {spot?.address}</p>
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-ink-2">
                    <span>{dateLabel(b.startTime)}</span>
                    <span>·</span>
                    <span>{timeLabel(b.startTime)} – {timeLabel(b.endTime)}</span>
                  </p>
                  {b.status === 'checkedIn' && <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-2"><span className="h-1.5 w-1.5 rounded-2xl bg-accent" /> {t('endsIn')} <Countdown endTime={b.endTime} /></p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display font-bold">{INR(b.totalAmount)}</p>
                  <ChevronRight size={16} className="ml-auto mt-1 text-muted" />
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </PageTransition>
  );
}
