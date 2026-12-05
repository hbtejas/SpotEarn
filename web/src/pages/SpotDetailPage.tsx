import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, CarFront, Clock3, Heart, MapPin, MessageCircle, Navigation, ShieldCheck, Star, Video, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Photo } from '@/components/photo';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { paiseToRupees } from '@/lib/format';
import type { PublicSpot } from '@/lib/types';

export default function SpotDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { t } = useI18n();
  const [saved, setSaved] = useState(false);
  const [viewers, setViewers] = useState(0);
  const spotQ = useQuery({ queryKey: ['challenge-spot', id], queryFn: async () => {
    const { data, error } = await supabase.from('public_spots').select('*').eq('city','Bengaluru').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Spot unavailable');
    return data as PublicSpot;
  } });
  const reviewsQ = useQuery({ queryKey: ['challenge-spot-reviews', id], enabled: Boolean(id), queryFn: async () => {
    const { data, error } = await supabase.from('public_spot_reviews').select('id,reviewer_name,rating,comment,created_at').eq('spot_id', id).order('created_at', { ascending: false }).limit(10);
    if (error) throw error;
    return data || [];
  } });
  const spot = spotQ.data;
  const photos = useMemo(() => spot?.photos?.length ? spot.photos : [], [spot]);

  useEffect(() => {
    if (!id) return;
    const channel = supabase.channel(`spot-viewers:${id}`, { config: { presence: { key: crypto.randomUUID() } } });
    channel.on('presence', { event: 'sync' }, () => setViewers(Object.keys(channel.presenceState()).length));
    channel.subscribe((status) => { if (status === 'SUBSCRIBED') void channel.track({ joined_at: new Date().toISOString() }); });
    return () => { void channel.untrack(); void supabase.removeChannel(channel); };
  }, [id]);

  const toggleFavorite = async () => {
    if (!profile) return toast.error('Log in to save this spot.');
    const result = saved
      ? await supabase.from('favorites').delete().eq('user_id', profile.id).eq('spot_id', id)
      : await supabase.from('favorites').insert({ user_id: profile.id, spot_id: id });
    if (result.error) return toast.error(result.error.message);
    setSaved(!saved);
    toast.success(saved ? 'Removed from favorites' : 'Saved to favorites');
  };

  if (spotQ.isLoading) return <AppShell><div className="space-y-4"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-36 rounded-xl" /></div></AppShell>;
  if (spotQ.error || !spot) return <AppShell><Card className="p-8 text-center"><h1 className="text-xl font-extrabold">Spot unavailable</h1><p className="mt-2 text-sm text-muted-foreground">This spot may have been booked or unlisted.</p><Link to="/search"><Button className="mt-5">Back to search</Button></Link></Card></AppShell>;

  return (
    <AppShell>
      <button onClick={() => navigate(-1)} className="mb-4 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground hover:text-foreground"><ArrowLeft size={16} /> Back to search</button>
      <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
        <section>
          <div className="grid h-[300px] grid-cols-2 gap-2 overflow-hidden rounded-xl sm:h-[440px]">
            <Photo path={photos[0]} alt={spot.title} className="h-full w-full object-cover" />
            <div className="grid grid-rows-2 gap-2 overflow-hidden">{photos.slice(1,3).map((photo,index) => <Photo key={index} path={photo} alt={`${spot.title} photo ${index+2}`} className="h-full w-full object-cover" />)}{photos.length < 2 && <div className="grid place-items-center rounded-lg bg-secondary text-xs text-muted-foreground">Photos from verified host</div>}</div>
          </div>
          <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">{spot.area}</p><h1 className="mt-1 text-2xl font-extrabold tracking-[-.04em] sm:text-3xl">{spot.title}</h1><p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={15} /> Exact address is shared after booking</p></div>
            <Button variant="outline" size="icon" aria-label="Save spot" aria-pressed={saved} onClick={toggleFavorite}><Heart size={18} className={saved ? 'fill-primary text-primary' : ''} /></Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2"><Badge variant="success"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-success" /> Available</Badge><Badge variant="outline"><BadgeCheck size={12} className="mr-1" /> Verified host</Badge><Badge variant="outline"><Star size={12} className="mr-1 fill-primary text-primary" /> {Number(spot.rating).toFixed(1)} ({spot.review_count} reviews)</Badge>{viewers>1&&<Badge variant="warning">{viewers} people viewing now</Badge>}</div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {(spot.amenities || []).map((amenity) => {
              const lower = amenity.toLowerCase(); const Icon = lower.includes('cctv') ? Video : lower.includes('ev') ? Zap : lower.includes('covered') ? ShieldCheck : CarFront;
              return <Card key={amenity} className="flex items-center gap-2.5 p-3"><Icon size={16} className="text-primary" /><span className="text-xs font-semibold">{amenity}</span></Card>;
            })}
          </div>
          <Card className="mt-5 p-5"><h2 className="font-bold">Parking details</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Park in the assigned private slot. Gate instructions and the host contact are shared securely after your booking is confirmed.</p><div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><Clock3 size={14} /> Hourly and full-day</span><span className="inline-flex items-center gap-1"><CalendarDays size={14} /> Monthly pass available when listed</span></div></Card>
          <Card className="mt-4 p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold">Reviews</h2><p className="mt-1 text-[10px] text-muted-foreground">Recent reviews from completed bookings</p></div><Badge variant="outline"><Star size={12} className="mr-1 fill-primary text-primary"/>{Number(spot.rating).toFixed(1)}</Badge></div><div className="mt-4 space-y-3">{reviewsQ.isLoading&&<p className="text-xs text-muted-foreground">Loading reviews…</p>}{(reviewsQ.data||[]).length===0&&!reviewsQ.isLoading&&<p className="text-xs text-muted-foreground">No completed reviews yet.</p>}{(reviewsQ.data||[]).map((review:any)=><div key={review.id} className="border-t border-border pt-3"><div className="flex items-center justify-between"><p className="text-xs font-bold">{review.reviewer_name||'SpotEarn driver'}</p><span className="flex items-center gap-1 text-xs font-bold"><Star size={12} className="fill-primary text-primary"/>{review.rating}/5</span></div>{review.comment&&<p className="mt-1 text-xs leading-5 text-muted-foreground">{review.comment}</p>}</div>)}</div></Card>
        </section>
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5 sm:p-6">
            <div className="flex items-end justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-muted-foreground">Starting at</p><p className="mt-1 text-4xl font-extrabold tracking-[-.06em] text-primary">₹{paiseToRupees(spot.price_per_hour_paise)}<span className="text-sm text-muted-foreground"> /hr</span></p></div><div className="text-right"><p className="text-[11px] text-muted-foreground">Host</p><p className="font-bold">{spot.host_name}</p></div></div>
            {spot.price_per_day_paise && <p className="mt-3 text-xs text-muted-foreground">Full day ₹{paiseToRupees(spot.price_per_day_paise)}{spot.price_per_month_paise ? ` · Monthly ₹${paiseToRupees(spot.price_per_month_paise)}` : ''}</p>}
            <Link to={`/book/${spot.id}`} className="mt-5 block"><Button size="lg" className="w-full">Book this spot <ArrowRight size={17} /></Button></Link>
            <p className="mt-3 text-center text-[10px] text-muted-foreground">Payment stays in escrow until checkout. Cancel based on the displayed policy.</p>
            <Button variant="outline" className="mt-3 w-full" onClick={() => toast.info('Host chat opens after a confirmed booking.')}><MessageCircle size={16} /> {t('chatHost')}</Button>
            <Button variant="ghost" className="mt-2 w-full" onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lng}`, '_blank', 'noopener,noreferrer')}><MapPin size={16} /> {t('navigate')}</Button>
          </Card>
          <Card className="p-5"><h3 className="font-bold">Booking protection</h3><div className="mt-3 space-y-3 text-xs text-muted-foreground"><p className="flex gap-2"><ShieldCheck size={15} className="shrink-0 text-success" /> Your booking and payment are protected by a confirmed entry pass.</p><p className="flex gap-2"><BadgeCheck size={15} className="shrink-0 text-primary" /> Host identity is verified before this listing goes live.</p></div></Card>
        </aside>
      </div>
    </AppShell>
  );
}
