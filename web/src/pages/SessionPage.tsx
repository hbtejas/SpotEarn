import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock3, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatTime } from '@/lib/format';
import type { BookingRow } from '@/lib/types';

export default function SessionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const bookingQ = useQuery({ queryKey: ['challenge-booking', id], queryFn: async () => {
    const { data, error } = await supabase.from('bookings').select('*').eq('id', id).single();
    if (error) throw error;
    return data as BookingRow;
  } });
  const booking = bookingQ.data;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const channel = supabase.channel(`session:${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${id}` }, () => queryClient.invalidateQueries({ queryKey: ['challenge-booking', id] })).subscribe();
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [id, queryClient]);

  const remaining = booking ? Math.max(0, Math.floor((new Date(booking.end_time).getTime() - now) / 1000)) : 0;
  const total = booking ? Math.max(1, Math.floor((new Date(booking.end_time).getTime() - new Date(booking.start_time).getTime()) / 1000)) : 1;
  const ratio = remaining / total;
  const color = remaining <= 5 * 60 ? 'text-danger' : remaining <= 15 * 60 ? 'text-primary' : 'text-success';
  const clock = `${String(Math.floor(remaining/3600)).padStart(2,'0')}:${String(Math.floor((remaining%3600)/60)).padStart(2,'0')}:${String(remaining%60).padStart(2,'0')}`;

  const extend = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('extend_booking', { p_booking_id: id, p_minutes: 30 });
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success('30 minutes added'); await queryClient.invalidateQueries({ queryKey: ['challenge-booking', id] }); }
  };
  const end = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('checkout_booking', { p_booking_id: id });
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success('Session ended'); navigate(`/bookings/${id}`); }
  };

  if (bookingQ.isLoading) return <AppShell><div className="grid min-h-[50vh] place-items-center"><Spinner className="text-primary" /></div></AppShell>;
  if (!booking || !profile || (booking.driver_id !== profile.id && booking.host_id !== profile.id)) return <AppShell><Card className="p-6">Session unavailable</Card></AppShell>;
  if (booking.status !== 'checked_in') return <AppShell><Card className="p-6"><p className="font-bold">Session is {booking.status.replace('_',' ')}</p><Button className="mt-4" onClick={() => navigate(`/bookings/${id}`)}>Back to booking</Button></Card></AppShell>;

  return (
    <AppShell>
      <div className="mx-auto max-w-xl">
        <p className="text-center text-[10px] font-bold uppercase tracking-[.16em] text-primary">Live parking session</p>
        <Card className="mt-4 overflow-hidden p-6 text-center sm:p-9">
          <div className="mx-auto grid h-3 w-full max-w-sm grid-cols-12 overflow-hidden rounded-pill bg-secondary">
            {Array.from({ length: 12 }).map((_, index) => <div key={index} className={index/12 < ratio ? (remaining <= 300 ? 'bg-danger' : remaining <= 900 ? 'bg-primary' : 'bg-success') : 'bg-transparent'} />)}
          </div>
          <motion.p key={clock} initial={{ opacity: .7, scale: .99 }} animate={{ opacity: 1, scale: 1 }} className={`mt-8 font-mono text-5xl font-black tracking-[-.06em] sm:text-7xl ${color}`}>{clock}</motion.p>
          <p className="mt-2 text-sm text-muted-foreground">Time remaining</p>
          <div className="mx-auto mt-6 grid max-w-sm grid-cols-2 gap-3 text-left">
            <div className="rounded-md bg-secondary p-3"><p className="text-[10px] text-muted-foreground">Started</p><p className="mt-1 text-sm font-bold">{formatTime(booking.checked_in_at || booking.start_time)}</p></div>
            <div className="rounded-md bg-secondary p-3"><p className="text-[10px] text-muted-foreground">Ends</p><p className="mt-1 text-sm font-bold">{formatTime(booking.end_time)}</p></div>
          </div>
          {remaining <= 900 && <p className="mt-5 rounded-md bg-primary/10 p-3 text-xs font-bold text-primary">Your parking time is ending soon.</p>}
          {remaining === 0 && <p className="mt-4 rounded-md bg-danger/10 p-3 text-xs font-bold text-danger">Overstay charges may apply every 30 minutes.</p>}
          <div className="mt-7 grid grid-cols-2 gap-3">
            <Button size="lg" onClick={extend} disabled={busy}><Plus size={17} /> Add 30 min</Button>
            <Button size="lg" variant="outline" onClick={end} disabled={busy}><CheckCircle2 size={17} /> End session</Button>
          </div>
          <p className="mt-4 flex items-center justify-center gap-1 text-[10px] text-muted-foreground"><Clock3 size={12} /> Session timer syncs with your booking</p>
        </Card>
      </div>
    </AppShell>
  );
}
