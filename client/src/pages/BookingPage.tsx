import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { ArrowLeft, ArrowRight, Clock, CreditCard, Landmark, Loader2, ShieldCheck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage, getErrorCode } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { INR, money } from '../lib/format';
import { Button, Card, Input, Modal, Spinner, Stepper } from '../components/ui';
import { StatusBadge } from '../components/common';

type PayMethod = 'wallet' | 'upi' | 'razorpay';

function defaultTimes() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const dateString = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { date: dateString, start: '10:00', end: '18:00' };
}

function addHours(time: string, hours: number) {
  const [hour, minute] = time.split(':').map(Number);
  const next = Math.min(23, hour + Math.max(1, hours));
  return `${String(next).padStart(2, '0')}:${String(minute || 0).padStart(2, '0')}`;
}

export default function BookingPage() {
  const { spotId = '' } = useParams();
  const [params] = useSearchParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const plannedDate = params.get('date') || '';
  const plannedTime = params.get('time') || '';
  const plannedHours = Number(params.get('hours') || 0);
  const initial = defaultTimes();
  const [type, setType] = useState<'hourly' | 'fullDay' | 'monthly'>(plannedHours ? 'hourly' : 'fullDay');
  const [date, setDate] = useState(plannedDate || initial.date);
  const [start, setStart] = useState(plannedTime || initial.start);
  const [end, setEnd] = useState(plannedHours ? addHours(plannedTime || initial.start, plannedHours) : initial.end);
  const [method, setMethod] = useState<PayMethod>('upi');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [autoRenew, setAutoRenew] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topping, setTopping] = useState(false);
  const [booking, setBooking] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const { data, isLoading } = useQuery({
    queryKey: ['spot', spotId],
    queryFn: async () => (await api.get(`/spots/${spotId}`)).data,
    enabled: !!spotId,
  });
  const spot = data?.spot;

  useEffect(() => {
    if (type === 'fullDay') { setStart('10:00'); setEnd('18:00'); }
    if (type === 'hourly') { setEnd(addHours(start, plannedHours || 1)); }
  }, [type]);

  useEffect(() => {
    if (!booking?.holdExpiresAt) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.floor((new Date(booking.holdExpiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const int = setInterval(tick, 1000);
    return () => clearInterval(int);
  }, [booking?.holdExpiresAt]);

  const times = useMemo(() => {
    if (type === 'monthly') {
      const startHour = spot?.autoSchedule?.start || start || '10:00';
      const s = new Date(`${date}T${startHour}:00`);
      const e = new Date(s.getTime() + 30 * 86400000);
      return { startTime: s.toISOString(), endTime: e.toISOString() };
    }
    return { startTime: new Date(`${date}T${start}:00`).toISOString(), endTime: new Date(`${date}T${end}:00`).toISOString() };
  }, [date, start, end, type, spot?.autoSchedule?.start]);

  const hours = Math.max(1, Math.round((new Date(times.endTime).getTime() - new Date(times.startTime).getTime()) / 3600000));
  const invalidTime = type !== 'monthly'
    ? new Date(times.endTime).getTime() <= new Date(times.startTime).getTime() || new Date(times.startTime).getTime() < Date.now() - 60000
    : false;
  const base = !spot ? 0 : type === 'monthly' ? spot.pricePerMonth || spot.pricePerHour * 160 : type === 'fullDay' ? spot.pricePerDay || spot.pricePerHour * 8 : hours * spot.pricePerHour;
  const breakdown = money(base);
  const canPay = !!booking && secondsLeft > 0 && !busy;

  const createHold = async () => {
    if (!spot) return;
    setBusy(true);
    try {
      const { data: res } = await api.post('/bookings/hold', { spotId: spot._id, ...times, type, vehicleNumber: user?.vehicleNumber, autoRenew: type === 'monthly' ? autoRenew : false });
      setBooking(res.booking);
      toast.success('Spot held for 5 minutes. Complete payment.');
    } catch (err) {
      if (getErrorCode(err) === 'JUST_BOOKED') toast.error(t('conflict'));
      else toast.error(getErrorMessage(err));
    } finally { setBusy(false); }
  };

  const confirmAndFinish = async (extras: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      const { data: res } = await api.post('/bookings/confirm', {
        bookingId: booking?._id,
        method,
        ...extras,
      });
      confetti({ particleCount: 110, spread: 70, origin: { y: 0.65 }, colors: ['#1FA637', '#000000', '#FFFFFF'] });
      toast.success(t('success'));
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['nearby'] });
      setTimeout(() => navigate(`/app/booking/${res.booking._id}`), 500);
      return true;
    } catch (err) {
      const msg = getErrorMessage(err);
      if (getErrorCode(err) === 'INSUFFICIENT_FUNDS') { toast.error(t('insufficient')); setTopupOpen(true); }
      else toast.error(msg);
      return false;
    } finally { setBusy(false); }
  };

  const loadRazorpay = () => new Promise<any>((resolve, reject) => {
    if ((window as any).Razorpay) return resolve((window as any).Razorpay);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve((window as any).Razorpay);
    script.onerror = () => reject(new Error('Could not load Razorpay Checkout'));
    document.body.appendChild(script);
  });

  const pay = async () => {
    if (!booking) return;
    if (method === 'razorpay' && !simulateFailure) {
      try {
        const { data: order } = await api.post('/payments/create-order', { amount: breakdown.total, bookingId: booking._id });
        const Razorpay = await loadRazorpay();
        setBusy(false);
        await new Promise<void>((resolve, reject) => {
          const checkout = new Razorpay({
            key: order.keyId,
            amount: order.amount,
            currency: order.currency || 'INR',
            name: 'SpotEarn',
            description: spot?.title,
            order_id: order.orderId,
            prefill: { name: user?.name, contact: user?.phone },
            theme: { color: '#1FA637' },
            handler: async (response: any) => {
              const ok = await confirmAndFinish({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              });
              if (ok) resolve(); else reject(new Error('Payment confirmation failed'));
            },
            modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
          });
          checkout.open();
        });
        return;
      } catch (err) {
        if (getErrorCode(err) === 'RAZORPAY_DISABLED') {
          await confirmAndFinish();
          return;
        }
        if (getErrorMessage(err) !== 'Payment cancelled') toast.error(getErrorMessage(err));
        setBusy(false);
        return;
      }
    }
    await confirmAndFinish(simulateFailure ? { simulate: 'failure' } : {});
  };

  const topUp = async (amount: number) => {
    setTopping(true);
    try {
      const { data: res } = await api.post('/host/wallet/topup', { amount, method: 'upi' });
      if (user) setUser({ ...user, walletBalance: res.walletBalance });
      toast.success(`Added ${INR(amount)} to your wallet. You can pay now.`);
      setTopupOpen(false);
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setTopping(false); }
  };

  if (isLoading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;
  if (!spot) return <div className="py-20 text-center text-ink-2">Spot unavailable</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <button onClick={() => navigate(-1)} className="flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('back')}</button>
      <div>
        <p className="eyebrow text-accent">Booking</p>
        <h1 className="section-title mt-2">Book your spot</h1>
        <p className="mt-2 text-[15px] text-ink-2">{spot.title} · {spot.locality}</p>
      </div>
      <Card className="p-4">
        <Stepper steps={['Time', 'Payment', 'Entry pass']} current={booking ? 1 : 0} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5 md:p-6">
          <p className="label">{t('bookingType')}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              { id: 'hourly', label: t('hourly'), icon: Clock },
              { id: 'fullDay', label: t('fullDay'), icon: Landmark },
              { id: 'monthly', label: t('monthly'), icon: CreditCard },
            ].map((option) => {
              const Icon = option.icon;
              return (
                <button key={option.id} type="button" onClick={() => setType(option.id as any)} aria-pressed={type === option.id} className={`min-h-[76px] rounded-2xl border p-3 text-left font-display text-[12px] font-bold ${type === option.id ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2'}`}>
                  <Icon size={16} className="mb-2" aria-hidden="true" /> {option.label}
                </button>
              );
            })}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3"><label className="label" htmlFor="booking-date">{t('date')}</label><Input id="booking-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} min={new Date().toISOString().slice(0, 10)} /></div>
            {type !== 'monthly' && (
              <>
                <div><label className="label" htmlFor="booking-start">{t('startTime')}</label><Input id="booking-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
                <div><label className="label" htmlFor="booking-end">{t('endTime')}</label><Input id="booking-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
              </>
            )}
            {type === 'monthly' && <div className="sm:col-span-2 rounded-xl border border-line-soft bg-surface p-3 text-[12px] text-ink-2">Monthly pass runs for 30 days from the selected date. Night-mode building passes renew monthly.</div>}
          </div>
          {type === 'monthly' && (
            <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3">
              <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="mt-1 accent-accent" />
              <span className="text-[12px] text-ink-2"><span className="font-bold text-black">Auto-renew monthly pass</span><br />We will remind you before the next cycle. No automatic real-money mandate in this demo.</span>
            </label>
          )}
          <p className="mt-4 rounded-xl border border-accent bg-tint px-3 py-2.5 text-[11px] font-bold">{t('buffer')}</p>
          {invalidTime && <p role="alert" className="mt-2 rounded-xl border border-black px-3 py-2.5 text-[11px] font-bold">Choose a future start time and an end time after it.</p>}

          <div className="mt-5 rounded-xl border border-line bg-surface p-4">
            <p className="eyebrow mb-3 text-ink-2">{t('priceBreakdown')}</p>
            <div className="space-y-2.5 text-[14px]">
              <div className="flex justify-between gap-4"><span className="text-ink-2">{t('base')} {type === 'hourly' && `(${hours}h)`}</span><span>{INR(breakdown.base)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-ink-2">{t('platformFee')}</span><span>{INR(breakdown.commission, { decimals: true })}</span></div>
              <div className="flex justify-between gap-4"><span className="text-ink-2">{t('gst')}</span><span>{INR(breakdown.gst, { decimals: true })}</span></div>
              <div className="flex justify-between gap-4 border-t border-line pt-2.5 font-display text-lg font-bold"><span>{t('total')}</span><span>{INR(breakdown.total, { decimals: true })}</span></div>
            </div>
          </div>

          {!booking ? (
            <Button className="mt-4 w-full" size="lg" onClick={createHold} disabled={busy || invalidTime} loading={busy}>
              <ShieldCheck size={18} aria-hidden="true" /> Hold spot and continue
            </Button>
          ) : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-xl border border-accent bg-tint p-4" role="status" aria-live="polite">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[13px] font-bold"><Clock size={16} className="text-accent" aria-hidden="true" /> {t('holdExpiry')} {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}</span>
                <StatusBadge status="hold" />
              </div>
              {secondsLeft === 0 && <p className="mt-2 text-[11px] font-bold">{t('expired')}</p>}
            </motion.div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5 shadow-sm">
            <p className="label">{t('payment')}</p>
            <div className="space-y-2">
              {[
                { id: 'wallet', label: `${t('payWallet')} · ${INR(user?.walletBalance || 0)}`, icon: Wallet },
                { id: 'upi', label: `${t('payUpi')}`, icon: CreditCard },
                { id: 'razorpay', label: `${t('payRazorpay')}`, icon: Landmark },
              ].map((option) => {
                const Icon = option.icon;
                return (
                  <button key={option.id} type="button" disabled={!booking} onClick={() => setMethod(option.id as PayMethod)} aria-pressed={method === option.id} className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border p-3 text-left text-[13px] font-bold disabled:opacity-40 ${method === option.id ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2'}`}>
                    <Icon size={17} aria-hidden="true" /> {option.label}
                  </button>
                );
              })}
            </div>
            {booking && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface p-2.5 text-[11px] text-ink-2">
                <input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} className="accent-accent" /> {t('simulateFailure')}
              </label>
            )}
            {booking ? (
              <Button className="mt-3 w-full" size="lg" onClick={pay} disabled={!canPay} loading={busy}>
                {t('payNow')} {INR(breakdown.total, { decimals: true })} <ArrowRight size={16} aria-hidden="true" />
              </Button>
            ) : (
              <p className="mt-3 rounded-xl border border-line bg-canvas p-3 text-center text-[11px] text-ink-2">Hold the spot to unlock secure payment.</p>
            )}
            <p className="mt-3 text-center text-[10px] text-ink-2">Escrow protected · Released to the host after checkout</p>
          </Card>
          <Card className="p-4 text-[11px] text-ink-2">
            <p className="font-display text-[12px] font-bold text-black">Cancellation policy</p>
            <p className="mt-2 leading-5">More than 2 hours before start: 100% refund. Less than 2 hours: 80%. Host cancels: 100% refund.</p>
          </Card>
        </div>
      </div>

      <Modal open={topupOpen} onClose={() => setTopupOpen(false)} title="Top up your wallet">
        <p className="text-[15px] text-ink-2">Your wallet is short for this booking. Add funds with mock UPI and retry payment while the spot is still held.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {[500, 1000].map((amount) => (
            <button key={amount} type="button" onClick={() => topUp(amount)} disabled={topping} className="min-h-[56px] rounded-xl border border-line bg-surface p-3 font-display text-[13px] font-bold hover:border-black disabled:opacity-50">
              {topping ? 'Adding…' : `+ ${INR(amount)}`}
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
