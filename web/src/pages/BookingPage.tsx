import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Clock3, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { paiseToRupees } from '@/lib/format';
import type { PublicSpot } from '@/lib/types';

type BookingType = 'hourly' | 'full_day' | 'monthly';
type Hold = { id: string; hold_expires_at: string; base_amount_paise: number; commission_paise: number; gst_paise: number; total_amount_paise: number; host_earning_paise: number };

declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, handler: (response: any) => void) => void }; } }

function loadRazorpay() {
  return new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export default function BookingPage() {
  const { spotId = '' } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [type, setType] = useState<BookingType>('hourly');
  const [date, setDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [hold, setHold] = useState<Hold | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const paymentCapabilitiesQ = useQuery({ queryKey: ['challenge-payment-capabilities'], queryFn: async () => await api('/payments/capabilities'), staleTime: 60000 });

  useEffect(() => {
    if (!hold) return;
    const update = () => {
      const remaining = Math.max(0, Math.floor((new Date(hold.hold_expires_at).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setHold(null);
        toast.error('The 5-minute hold expired. Select a new time to try again.');
      }
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [hold]);

  const spotQ = useQuery({ queryKey: ['challenge-spot', spotId], queryFn: async () => {
    const { data, error } = await supabase.from('public_spots').select('*').eq('city','Bengaluru').eq('id', spotId).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Spot unavailable');
    return data as PublicSpot;
  } });
  const spot = spotQ.data;

  const range = useMemo(() => {
    const start = new Date(`${date}T${type === 'full_day' ? '10:00' : startTime}:00`);
    const end = type === 'full_day'
      ? new Date(`${date}T18:00:00`)
      : type === 'monthly'
        ? new Date(start.getTime() + 30 * 86400000)
        : new Date(`${date}T${endTime}:00`);
    return { start, end };
  }, [date, startTime, endTime, type]);

  const createHold = async () => {
    if (!spot || !profile) return;
    if (range.end <= range.start) return toast.error('End time must be after start time.');
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('create_booking_hold', {
        p_spot_id: spot.id,
        p_start: range.start.toISOString(),
        p_end: range.end.toISOString(),
        p_type: type,
        p_vehicle: profile.vehicle_type || 'sedan',
        p_idempotency: crypto.randomUUID(),
      });
      if (error) throw error;
      const booking = data as Hold;
      setHold(booking);
      setSecondsLeft(Math.max(0, Math.floor((new Date(booking.hold_expires_at).getTime() - Date.now()) / 1000)));
      toast.success('Spot held for 5 minutes. Complete payment to confirm.');
    } catch (error: any) { toast.error(error.message || 'Could not hold this spot'); }
    finally { setBusy(false); }
  };

  const confirmWallet = async () => {
    if (!hold) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('confirm_booking_wallet', { p_booking_id: hold.id });
      if (error) throw error;
      toast.success('Booking confirmed');
      navigate(`/bookings/${(data as any).id}`);
    } catch (error: any) { toast.error(error.message || 'Wallet payment failed'); }
    finally { setBusy(false); }
  };

  const confirmMock = async () => {
    if (!hold) return;
    setBusy(true);
    try {
      const { data } = await api('/payments/confirm-mock', { method: 'POST', body: JSON.stringify({ bookingId: hold.id }) });
      toast.success('Demo UPI payment confirmed');
      navigate(`/bookings/${data.booking.id}`);
    } catch (error: any) { toast.error(error.message || 'Demo UPI payment is unavailable'); }
    finally { setBusy(false); }
  };

  const payRazorpay = async () => {
    if (!hold) return;
    setBusy(true);
    try {
      const loaded = await loadRazorpay();
      if (!loaded || !window.Razorpay) throw new Error('Razorpay Checkout could not load');
      const order = await api('/payments/create-booking-order', { method: 'POST', body: JSON.stringify({ bookingId: hold.id }) });
      if (order.alreadyPaid) { navigate(`/bookings/${hold.id}`); return; }
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: 'INR',
        name: 'SpotEarn',
        description: spot?.title || 'Parking booking',
        order_id: order.orderId,
        handler: async (result: any) => {
          try {
            const fulfilled = await api('/payments/verify-booking-payment', { method: 'POST', body: JSON.stringify(result) });
            toast.success('Payment verified. Booking confirmed.');
            navigate(`/bookings/${fulfilled.booking.id}`);
          } catch (error: any) { toast.error(error.message || 'Payment verification failed'); }
        },
        prefill: { contact: profile?.phone || '' },
        theme: { color: '#3333CC' },
      });
      checkout.open();
    } catch (error: any) { toast.error(error.message || 'Razorpay is unavailable'); }
    finally { setBusy(false); }
  };

  if (spotQ.isLoading) return <AppShell><div className="grid min-h-[50vh] place-items-center"><Spinner className="text-primary" /></div></AppShell>;
  if (!spot) return <AppShell><Card className="p-6"><h1 className="text-xl font-extrabold">Spot unavailable</h1><Link to="/search" className="mt-4 inline-block"><Button>Back to search</Button></Link></Card></AppShell>;

  return (
    <AppShell>
      <Link to={`/spot/${spot.id}`} className="mb-4 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground"><ArrowLeft size={16} /> Back to spot</Link>
      <div className="grid gap-4 lg:grid-cols-[1fr_.8fr]">
        <Card className="p-5 sm:p-7">
          <Badge variant="success">Available now</Badge><h1 className="mt-3 text-2xl font-extrabold tracking-[-.04em]">Book {spot.title}</h1>
          {!hold ? <div className="mt-6 space-y-4">
            <div><Label htmlFor="booking-type">Booking type</Label><Select id="booking-type" value={type} onChange={(event) => setType(event.target.value as BookingType)}><option value="hourly">Hourly · min 1 hour</option><option value="full_day">Full day · 10 AM–6 PM</option><option value="monthly">Monthly pass · 30 days</option></Select></div>
            <div><Label htmlFor="booking-date">Date</Label><Input id="booking-date" type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={(event) => setDate(event.target.value)} /></div>
            {type === 'hourly' && <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="start-time">Start</Label><Input id="start-time" type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} /></div><div><Label htmlFor="end-time">End</Label><Input id="end-time" type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></div></div>}
            {type === 'monthly' && <p className="rounded-md bg-secondary p-3 text-xs text-muted-foreground">Monthly pass covers 30 days from the selected start date.</p>}
            <Button className="w-full" size="lg" onClick={createHold} disabled={busy} >{busy ? <Spinner /> : <Clock3 size={17} />} Hold this spot for 5 minutes</Button>
          </div> : <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between rounded-md border border-primary/40 bg-primary/10 p-4"><div><p className="text-xs font-bold">Spot held for you</p><p className="mt-1 text-[10px] text-muted-foreground">Complete payment before the timer reaches zero.</p></div><div className="font-extrabold text-primary">{Math.floor(secondsLeft/60)}:{String(secondsLeft%60).padStart(2,'0')}</div></div>
            <div className="space-y-2">
              <Button className="w-full" onClick={confirmWallet} disabled={busy || Number(profile?.wallet_balance_paise || 0) < hold.total_amount_paise}><span>Pay with wallet</span><strong>₹{paiseToRupees(hold.total_amount_paise)}</strong></Button>
              {Number(profile?.wallet_balance_paise || 0) < hold.total_amount_paise && <p className="text-center text-[10px] text-danger">Wallet balance is not enough for this booking.</p>}
              {paymentCapabilitiesQ.data?.razorpayConfigured
                ? <Button variant="outline" className="w-full" onClick={payRazorpay} disabled={busy}>Pay with Razorpay test <strong>₹{paiseToRupees(hold.total_amount_paise)}</strong></Button>
                : <p className="rounded-md bg-secondary p-3 text-center text-[10px] text-muted-foreground">Razorpay TEST keys are not configured on this Supabase project.</p>}
              {paymentCapabilitiesQ.data?.demoMode && <Button variant="secondary" className="w-full" onClick={confirmMock} disabled={busy}>Mock UPI demo</Button>}
            </div>
            <Button variant="ghost" className="w-full" onClick={() => setHold(null)}>Release hold</Button>
          </div>}
        </Card>
        <Card className="h-fit p-5 sm:p-7">
          <div className="flex items-center justify-between"><h2 className="font-extrabold">Price breakdown</h2><ShieldCheck size={18} className="text-success" /></div>
          {hold ? <div className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Base</span><span>₹{paiseToRupees(hold.base_amount_paise)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Platform fee (12%)</span><span>₹{paiseToRupees(hold.commission_paise)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">GST (18% on fee)</span><span>₹{paiseToRupees(hold.gst_paise)}</span></div>
            <div className="flex justify-between border-t border-border pt-3 text-base font-extrabold"><span>Total</span><span className="text-primary">₹{paiseToRupees(hold.total_amount_paise)}</span></div>
          </div> : <div className="mt-5 rounded-md bg-secondary p-4 text-xs text-muted-foreground">The server calculates the final price from the live spot rates after you select your time.</div>}
          <div className="mt-6 space-y-2 text-[11px] text-muted-foreground"><p className="flex gap-2"><ShieldCheck size={14} className="shrink-0 text-success" /> Payment is held in escrow until checkout.</p><p className="flex gap-2"><CalendarDays size={14} className="shrink-0 text-primary" /> Cancellation refunds follow the displayed policy.</p></div>
        </Card>
      </div>
    </AppShell>
  );
}
