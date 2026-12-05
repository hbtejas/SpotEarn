import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Clock3, MapPin } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { SpotCard } from '@/components/spot-card';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatDateTime, paiseToRupees } from '@/lib/format';
import type { BookingRow, PublicSpot } from '@/lib/types';

export default function BookingsPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState('upcoming');
  const bookingsQ = useQuery({ queryKey: ['my-bookings', profile?.id], enabled: Boolean(profile), queryFn: async () => {
    const { data, error } = await supabase.from('bookings').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return (data || []) as BookingRow[];
  } });
  const spotsQ = useQuery({ queryKey: ['public-spots-for-bookings'], queryFn: async () => {
    const { data, error } = await supabase.from('public_spots').select('*').eq('city','Bengaluru').limit(200);
    if (error) throw error;
    return (data || []) as PublicSpot[];
  } });
  const spots = useMemo(() => new Map((spotsQ.data || []).map((spot) => [spot.id, spot])), [spotsQ.data]);
  const items = (bookingsQ.data || []).filter((booking) => tab === 'upcoming' ? ['hold','confirmed','checked_in'].includes(booking.status) : ['checked_out','cancelled','no_show'].includes(booking.status));

  return (
    <AppShell>
      <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Your activity</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Bookings</h1></div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="upcoming">Upcoming</TabsTrigger><TabsTrigger value="past">Past</TabsTrigger></TabsList>
        <TabsContent value={tab} className="mt-4">
          {(bookingsQ.isLoading || spotsQ.isLoading) && <div className="grid gap-3 md:grid-cols-2">{[0,1,2,3].map((n) => <Skeleton key={n} className="h-36 rounded-xl" />)}</div>}
          {bookingsQ.error && <Card className="p-5 text-sm text-danger">Could not load bookings. Retry from your profile.</Card>}
          {!bookingsQ.isLoading && items.length === 0 && <EmptyState icon={<CalendarDays />} title="No bookings here" body={tab === 'upcoming' ? 'Search Bengaluru to find a parking spot.' : 'Completed and cancelled bookings will appear here.'} action={<Link to="/search"><Button>Find parking</Button></Link>} />}
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((booking) => {
              const spot = spots.get(booking.spot_id);
              return <Link key={booking.id} to={`/bookings/${booking.id}`}><Card className="flex gap-4 p-4 transition-colors hover:border-primary/50">
                <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-secondary"><MapPin className="text-primary" /></div>
                <div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><h2 className="truncate font-bold">{spot?.title || 'Parking booking'}</h2><span className="rounded-pill bg-secondary px-2 py-1 text-[9px] font-bold uppercase">{booking.status.replace('_',' ')}</span></div><p className="mt-1 truncate text-xs text-muted-foreground">{spot?.area || 'Bengaluru'}</p><p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 size={12} /> {formatDateTime(booking.start_time)}</p><p className="mt-1 text-sm font-extrabold text-primary">₹{paiseToRupees(booking.total_amount_paise)}</p></div>
              </Card></Link>;
            })}
          </div>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
