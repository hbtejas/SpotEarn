import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, Camera, CheckCircle2, Clock, MapPin, ShieldCheck, Star, Users, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { getSocket, connectSocket, useSocketEvent } from '../lib/socket';
import { useAuth } from '../store/auth';
import { INR } from '../lib/format';
import { PageTransition } from '../components/common';
import { SpotMap } from '../components/maps';
import { Badge, Button, Card, EmptyState, Spinner, Tabs } from '../components/ui';
import { cn } from '../lib/cn';
import FavoriteButton from '../components/FavoriteButton';

export default function SpotDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const token = useAuth((s) => s.token);
  const [photo, setPhoto] = useState(0);
  const [viewers, setViewers] = useState(0);
  const [tab, setTab] = useState('details');
  const planQuery = new URLSearchParams(params).toString();
  const bookHref = `/app/book/${id}${planQuery ? `?${planQuery}` : ''}`;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['spot', id],
    queryFn: async () => (await api.get(`/spots/${id}`)).data,
    enabled: !!id,
  });

  useEffect(() => {
    if (!token) return;
    connectSocket(token);
    const s = getSocket();
    s?.emit('join-spot', id);
    return () => { s?.emit('leave-spot', id); };
  }, [id, token]);

  useSocketEvent<any>('viewing_count', (p) => { if (String(p.spotId) === id) setViewers(p.count); });
  useSocketEvent<any>('spot_unlisted', (s) => { if (String(s?._id) === id) refetch(); });
  useSocketEvent<any>('spot_booked', (b) => { if (String(b.spotId) === id) refetch(); });
  useSocketEvent<any>('price_changed', (s) => { if (String(s?._id) === id) refetch(); });

  if (isLoading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;
  if (isError || !data?.spot) return <EmptyState title="Spot unavailable" body="This spot may have been removed." action={<Button onClick={() => navigate('/app/search')}>Back to search</Button>} />;

  const spot = data.spot;
  const reviews = data.reviews || [];
  const availability = data.availability || [];

  return (
    <PageTransition>
      <div className="mb-4 flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('back')}</button>
        <div className="flex items-center gap-2 text-[11px] text-ink-2" aria-live="polite"><Users size={13} aria-hidden="true" /> {viewers || 0} {t('viewing')}</div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0 space-y-5">
          <Card className="overflow-hidden p-0">
            <div className="relative h-[260px] sm:h-[380px] bg-panel2">
              <img src={spot.photos?.[photo] || spot.photos?.[0]} alt={spot.title} className="editorial-image h-full w-full object-cover" />
              <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
                <Badge tone={spot.isListed ? 'green' : 'red'}>{spot.isListed ? 'Available' : 'Paused'}</Badge>
                <Badge tone="yellow"><Star size={11} fill="currentColor" aria-hidden="true" /> {spot.rating?.toFixed(1) || 'New'} ({spot.reviewCount})</Badge>
              </div>
              {spot.photos?.length > 1 && (
                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-2xl bg-black/50 p-1">
                  {spot.photos.map((image: string, index: number) => (
                    <button key={image + index} onClick={() => setPhoto(index)} className="grid h-6 w-6 place-items-center" aria-label={`Photo ${index + 1}`} aria-pressed={index === photo}>
                      <span className={cn('h-1.5 rounded-2xl transition-all', index === photo ? 'w-5 bg-accent' : 'w-1.5 bg-on-dark/60')} />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="p-5 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.03em] md:text-[40px]">{spot.title}</h1>
                  <div className="mt-3"><FavoriteButton spotId={String(spot._id)} /></div>
                  <p className="mt-2 flex items-center gap-1.5 text-[15px] text-ink-2"><MapPin size={14} aria-hidden="true" /> {spot.address}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-2">
                    <span className="inline-flex items-center gap-1"><BadgeCheck size={13} className="text-accent" aria-hidden="true" /> Hosted by {spot.host?.name}</span>
                    {spot.host?.isVerified && <span className="chip border-accent bg-tint py-0.5 text-black">Phone verified</span>}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-3xl font-bold tracking-[-0.04em]">{INR(spot.pricePerHour)}</p>
                  <p className="text-[11px] text-ink-2">{t('perHour')}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {spot.amenities?.covered && <Badge><ShieldCheck size={11} aria-hidden="true" /> {t('covered')}</Badge>}
                {spot.amenities?.cctv && <Badge><Camera size={11} aria-hidden="true" /> CCTV</Badge>}
                {spot.amenities?.evCharging && <Badge tone="yellow"><Zap size={11} aria-hidden="true" /> EV charging</Badge>}
                {spot.vehicleTypes.map((vehicle: string) => <Badge key={vehicle}>{vehicle[0].toUpperCase() + vehicle.slice(1)}</Badge>)}
                {spot.isBulk && <Badge tone="dark">{spot.availableSlots ?? spot.capacity} of {spot.capacity} slots free</Badge>}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <Tabs tabs={[{ id: 'details', label: t('detail') }, { id: 'rules', label: t('rules') }, { id: 'reviews', label: `${t('reviews')} (${reviews.length})` }]} active={tab} onChange={setTab} />
            <div className="mt-4 text-[15px]">
              {tab === 'details' && (
                <div className="space-y-6">
                  <div>
                    <p className="mb-1 flex items-center gap-1.5 font-display font-bold"><Clock size={15} className="text-accent" aria-hidden="true" /> Available timing</p>
                    <p className="text-ink-2">{spot.autoSchedule ? `${spot.autoSchedule.start} – ${spot.autoSchedule.end} · ${spot.autoSchedule.days.map((d: number) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]).join(', ')}` : 'Always available when listed'}</p>
                  </div>
                  <div>
                    <p className="mb-1 flex items-center gap-1.5 font-display font-bold"><ShieldCheck size={15} className="text-accent" aria-hidden="true" /> {t('gateEntry')}</p>
                    <p className="text-ink-2">{spot.gateInstructions || 'Show your QR pass at the gate. Security will verify the OTP.'}</p>
                  </div>
                  <div>
                    <p className="mb-3 font-display font-bold">{t('amenities')}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {[
                        ['Covered', spot.amenities?.covered], ['CCTV', spot.amenities?.cctv], ['EV charging', spot.amenities?.evCharging],
                      ].map(([label, ok]) => (
                        <div key={label as string} className={cn('flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[12px] font-bold', ok ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2')}>
                          <CheckCircle2 size={13} className={ok ? 'text-accent' : ''} aria-hidden="true" /> {label as string}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-3 font-display font-bold">{t('availability')}</p>
                    <div className="space-y-1.5">
                      {availability.map((day: any) => (
                        <div key={day.date} className="flex items-center justify-between rounded-xl border border-line-soft bg-surface px-3 py-2.5 text-[12px]">
                          <span>{new Date(day.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                          <span className={cn('inline-flex items-center gap-1.5 font-bold', day.booked.length ? 'text-ink-2' : 'text-black')}>
                            <span className={cn('h-1.5 w-1.5 rounded-2xl', day.booked.length ? 'bg-ink-3' : 'bg-accent')} /> {day.booked.length ? `${day.booked.length} booking(s)` : 'Free'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {tab === 'rules' && (
                <ul className="space-y-2">
                  {(spot.societyRules || []).map((rule: string) => <li key={rule} className="flex items-start gap-2 rounded-xl border border-line-soft bg-surface px-3 py-3 text-ink-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" /> {rule}</li>)}
                  {(!spot.societyRules || spot.societyRules.length === 0) && <p className="text-ink-2">No special rules. Follow building security instructions.</p>}
                </ul>
              )}
              {tab === 'reviews' && (
                <div className="space-y-2">
                  {reviews.length === 0 && <p className="text-ink-2">{t('noReviews')}</p>}
                  {reviews.map((review: any) => (
                    <div key={review._id} className="rounded-xl border border-line-soft bg-surface p-4">
                      <div className="flex items-center justify-between"><span className="text-[12px] font-bold">{review.from?.name}</span><span className="flex items-center gap-1 text-[12px] font-bold"><Star size={11} className="fill-accent text-accent" aria-hidden="true" /> {review.rating}</span></div>
                      <p className="mt-2 text-[13px] text-ink-2">{review.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-[96px] lg:self-start">
          <Card className="p-5 shadow-sm md:p-6">
            <p className="eyebrow text-accent">Your price</p>
            <p className="mt-3 font-display text-[40px] font-bold leading-none tracking-[-0.04em]">{INR(spot.pricePerHour)}<span className="ml-1 font-body text-[13px] font-normal text-ink-2">/ {t('perHour')}</span></p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              {spot.pricePerDay && <div className="rounded-xl border border-line-soft p-3"><p className="text-ink-2">{t('perDay')}</p><p className="mt-1 font-display text-[15px] font-bold">{INR(spot.pricePerDay)}</p></div>}
              {spot.pricePerMonth && <div className="rounded-xl border border-line-soft p-3"><p className="text-ink-2">{t('perMonth')}</p><p className="mt-1 font-display text-[15px] font-bold">{INR(spot.pricePerMonth)}</p></div>}
            </div>
            {planQuery && (
              <div className="mt-4 rounded-xl border border-accent bg-tint p-3 text-[11px] font-bold">
                Planning context saved. You can adjust times before paying.
              </div>
            )}
            {!spot.isListed && (
              <div className="mt-4 rounded-xl border border-black bg-canvas p-3 text-[11px] font-bold">Host paused new bookings. Existing bookings stay safe.</div>
            )}
            <Button className="mt-5 w-full" size="lg" disabled={!spot.isListed} onClick={() => navigate(bookHref)}>{t('bookNow')}</Button>
            <p className="mt-3 text-center text-[10px] leading-4 text-ink-2">Free cancellation up to 2 hours before start. Escrow protected.</p>
            <div className="mt-4 flex items-center justify-center gap-3 border-t border-line pt-3 text-[10px] text-ink-2">
              <span className="inline-flex items-center gap-1"><ShieldCheck size={11} className="text-accent" aria-hidden="true" /> Escrow</span>
              <span className="inline-flex items-center gap-1"><BadgeCheck size={11} className="text-accent" aria-hidden="true" /> Verified host</span>
            </div>
          </Card>
          <Card className="overflow-hidden p-0">
            <SpotMap spots={[spot]} center={{ lat: spot.lat, lng: spot.lng }} height="200px" />
            <div className="p-4">
              <p className="flex items-center gap-1.5 font-display text-[13px] font-bold"><MapPin size={14} className="text-accent" aria-hidden="true" /> {spot.locality}, {spot.city}</p>
              <p className="mt-1 text-[11px] text-ink-2">{spot.buildingName || spot.address}</p>
            </div>
          </Card>
        </div>
      </div>
    </PageTransition>
  );
}
