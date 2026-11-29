import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowDownToLine, Banknote, CalendarDays, Clock3, Loader2, PlusCircle, Wallet } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import confetti from 'canvas-confetti';
import { api, getErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { INR, timeLabel, dateLabel } from '../lib/format';
import { CountUp, PageTransition, StatusBadge } from '../components/common';
import { Button, Card, Input, Modal, Spinner, Tabs } from '../components/ui';
import { designTokens } from '../lib/design-tokens';
import YoupiCheckoutModal from '../components/YoupiCheckoutModal';
import type { YoupiOrder } from '../lib/types';
import { Link } from 'react-router-dom';

export default function EarningsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [upiId, setUpiId] = useState('');
  const [topupAmount, setTopupAmount] = useState(500);
  const [tab, setTab] = useState('transactions');
  const [busy, setBusy] = useState(false);
  const [youpiOrder, setYoupiOrder] = useState<YoupiOrder | null>(null);

  const { data: capability } = useQuery({
    queryKey: ['payment-capabilities'],
    queryFn: async () => (await api.get('/payments/capabilities')).data,
  });
  const youpiEnabled = Boolean(capability?.youpi?.enabled);

  const { data, isLoading } = useQuery({
    queryKey: ['earnings'],
    queryFn: async () => (await api.get('/host/earnings')).data,
  });
  const celebrated = useRef(false);
  useEffect(() => {
    if (data && data.monthEarning > 0 && !celebrated.current) {
      celebrated.current = true;
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.35 }, colors: [designTokens.accent, designTokens.ink, designTokens.onDark] });
    }
  }, [data]);

  const requestPayout = async () => {
    setBusy(true);
    try {
      await api.post('/host/payouts', { amount: Number(payoutAmount), upiId });
      confetti({ particleCount: 80, spread: 60, colors: [designTokens.accent, designTokens.onDark] });
      toast.success(t('payoutRequested'));
      setPayoutOpen(false);
      qc.invalidateQueries({ queryKey: ['earnings'] });
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const topUp = async () => {
    setBusy(true);
    try {
      const { data: order } = await api.post('/payments/youpi/orders', { amount: topupAmount, purpose: 'wallet_topup' });
      setTopupOpen(false);
      setYoupiOrder(order);
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const handleYoupiSettled = async () => {
    setYoupiOrder(null);
    confetti({ particleCount: 90, spread: 60, colors: [designTokens.accent, designTokens.ink, designTokens.onDark] });
    toast.success(`Wallet topped up by ${INR(topupAmount)}`);
    qc.invalidateQueries({ queryKey: ['earnings'] });
    try {
      const { data: fresh } = await api.get('/auth/me');
      if (me) setUser(fresh);
    } catch {}
  };

  if (isLoading || !data) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;

  const chart = (data.chart || []).map((c: any) => ({ ...c, date: c.date.slice(5) }));

  return (
    <PageTransition>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow text-accent">Host performance</p>
            <h1 className="section-title mt-2">{t('earnings')}</h1>
            <p className="mt-2 text-[15px] text-ink-2">{t('earningsThisMonth')}. Escrow is released after checkout.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/app/payments"><Button variant="ghost" size="sm">Payment history</Button></Link>
            <Button variant="secondary" size="sm" onClick={() => setTopupOpen(true)}><PlusCircle size={15} aria-hidden="true" /> {t('topUp')}</Button>
            <Button size="sm" onClick={() => setPayoutOpen(true)}><ArrowDownToLine size={15} aria-hidden="true" /> {t('requestPayout')}</Button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <Card className="border-accent bg-tint p-6 md:p-8">
            <p className="eyebrow text-ink-2">{t('earningsThisMonth')}</p>
            <CountUp value={data.monthEarning} className="display-stat mt-4 block text-black" />
            <p className="mt-4 max-w-sm text-[13px] leading-6 text-ink-2">Your base earnings for this month. Platform fee and GST are paid by the driver; they never reduce this figure.</p>
          </Card>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <div className="card flex items-center justify-between p-4"><div><p className="text-[10px] font-bold text-ink-2">{t('walletBalance')}</p><p className="mt-1 font-display text-2xl font-bold">{INR(data.walletBalance)}</p></div><Wallet size={18} className="text-accent" aria-hidden="true" /></div>
            <div className="card flex items-center justify-between p-4"><div><p className="text-[10px] font-bold text-ink-2">In escrow</p><p className="mt-1 font-display text-2xl font-bold">{INR(data.pendingEscrow)}</p></div><Clock3 size={18} className="text-accent" aria-hidden="true" /></div>
            <div className="card flex items-center justify-between p-4"><div><p className="text-[10px] font-bold text-ink-2">Total bookings</p><p className="mt-1 font-display text-2xl font-bold">{data.totalBookings}</p></div><CalendarDays size={18} className="text-accent" aria-hidden="true" /></div>
          </div>
        </div>

        <Card className="p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-lg font-bold">Daily earnings</p>
            <span className="chip border-accent bg-tint text-black"><Banknote size={11} aria-hidden="true" /> Released</span>
          </div>
          <div className="mt-5 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart}>
                <defs><linearGradient id="accent-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={designTokens.accent} stopOpacity={0.28} /><stop offset="100%" stopColor={designTokens.accent} stopOpacity={0} /></linearGradient></defs>
                <XAxis dataKey="date" stroke={designTokens.ink3} fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke={designTokens.ink3} fontSize={10} tickLine={false} axisLine={false} width={40} />
                <Tooltip contentStyle={{ background: designTokens.surface, border: `1px solid ${designTokens.line}`, borderRadius: 8, color: designTokens.ink, fontFamily: "'Nunito Sans', sans-serif", fontSize: 12 }} formatter={(value: any) => [INR(Number(value)), 'Earned']} />
                <Area type="monotone" dataKey="amount" stroke={designTokens.accent} strokeWidth={2} fill="url(#accent-fill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 md:p-6">
          <p className="font-display text-lg font-bold">{t('todayTimeline')}</p>
          {(data.todayBookings || []).length === 0 && <p className="py-8 text-center text-[15px] text-ink-2">No bookings today yet.</p>}
          <div className="mt-4 space-y-2">
            {data.todayBookings.map((booking: any, index: number) => (
              <motion.div key={booking._id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.04 }} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft bg-surface px-4 py-3">
                <div>
                  <p className="font-display text-[13px] font-bold">{booking.spotTitle} · Slot {booking.slotNo || '—'}</p>
                  <p className="mt-0.5 text-[11px] text-ink-2">{booking.driverName} · {timeLabel(booking.startTime)}–{timeLabel(booking.endTime)}</p>
                </div>
                <div className="flex items-center gap-3 text-right"><p className="font-display text-[13px] font-bold">+{INR(booking.hostEarning)}</p><StatusBadge status={booking.status} /></div>
              </motion.div>
            ))}
          </div>
        </Card>

        <Card className="p-5 md:p-6">
          <Tabs tabs={[{ id: 'transactions', label: t('transactions') }, { id: 'payouts', label: 'Payouts' }]} active={tab} onChange={setTab} />
          <div className="mt-4 space-y-2">
            {tab === 'transactions' && (data.transactions || []).map((payment: any) => (
              <div key={payment._id} className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-4 py-3 text-[13px]">
                <div><p className="font-bold">{payment.method?.toUpperCase()} · {payment.status}</p><p className="mt-0.5 text-[11px] text-ink-2">{new Date(payment.createdAt).toLocaleString('en-IN')}</p></div>
                <p className="font-display font-bold">{INR(payment.amount)}</p>
              </div>
            ))}
            {tab === 'payouts' && (data.payouts || []).map((payout: any) => (
              <div key={payout._id} className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-4 py-3 text-[13px]">
                <div><p className="font-bold">{payout.upiId} · {payout.status}</p><p className="mt-0.5 text-[11px] text-ink-2">{new Date(payout.createdAt).toLocaleString('en-IN')}</p></div>
                <p className="font-display font-bold">−{INR(payout.amount)}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Modal open={payoutOpen} onClose={() => setPayoutOpen(false)} title={t('requestPayout')}>
        <div className="space-y-4">
          <div className="rounded-xl border border-accent bg-tint p-3 text-[13px]">Available: <span className="font-display font-bold">{INR(data.walletBalance)}</span></div>
          <div><label className="label" htmlFor="payout-amount">{t('amount')}</label><Input id="payout-amount" type="number" min={100} value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} placeholder="1000" /></div>
          <div><label className="label" htmlFor="payout-upi">{t('upiId')}</label><Input id="payout-upi" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@upi" /></div>
          <Button className="w-full" onClick={requestPayout} disabled={busy || !payoutAmount || !upiId} loading={busy}>Request payout</Button>
        </div>
      </Modal>

      <Modal open={topupOpen} onClose={() => setTopupOpen(false)} title={t('topUp')}>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[200, 500, 1000].map((amount) => (
              <button key={amount} type="button" onClick={() => setTopupAmount(amount)} aria-pressed={topupAmount === amount} className={`min-h-[52px] rounded-xl border px-2 font-display text-[13px] font-bold ${topupAmount === amount ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2'}`}>{INR(amount)}</button>
            ))}
          </div>
          <Button className="w-full" onClick={topUp} disabled={busy || !youpiEnabled} loading={busy}>
            {youpiEnabled ? `Pay ${INR(topupAmount)} via YouPI UPI` : 'YouPI UPI is not configured'}
          </Button>
          <p className="text-center text-[10px] text-ink-2">Wallet is credited only after the gateway reconciliation.</p>
        </div>
      </Modal>
      <YoupiCheckoutModal order={youpiOrder} onClose={() => setYoupiOrder(null)} onSettled={handleYoupiSettled} />
    </PageTransition>
  );
}
