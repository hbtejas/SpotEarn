import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, ExternalLink, TrendingUp, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/empty-state';
import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, paiseToRupees } from '@/lib/format';

function loadRazorpay() {
  return new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script'); script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(Boolean(window.Razorpay)); script.onerror = () => resolve(false); document.head.appendChild(script);
  });
}

export default function EarningsPage() {
  const { profile, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('500');
  const [busy, setBusy] = useState(false);
  const capabilitiesQ = useQuery({ queryKey: ['challenge-payment-capabilities'], queryFn: async () => await api('/payments/capabilities') });
  const transactionsQ = useQuery({ queryKey: ['challenge-wallet-tx', profile?.id], enabled: Boolean(profile), queryFn: async () => {
    const { data, error } = await supabase.from('wallet_transactions').select('*').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return data || [];
  } });
  const earningsQ = useQuery({ queryKey: ['challenge-host-earnings', profile?.id], enabled: profile?.role === 'host', queryFn: async () => {
    const { data, error } = await supabase.from('bookings').select('host_earning_paise').eq('host_id', profile!.id).eq('status', 'checked_out').limit(500);
    if (error) throw error;
    return (data || []).reduce((sum, item) => sum + Number(item.host_earning_paise || 0), 0);
  } });

  const topUp = async () => {
    const amountPaise = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 1000 || amountPaise > 10000000) return toast.error('Top-up must be between ₹10 and ₹100,000.');
    if (!capabilitiesQ.data?.razorpayConfigured) return toast.error('Razorpay TEST keys are not configured.');
    setBusy(true);
    try {
      if (!(await loadRazorpay()) || !window.Razorpay) throw new Error('Razorpay Checkout could not load');
      const order = await api('/payments/create-topup-order', { method: 'POST', body: JSON.stringify({ amountPaise, idempotencyKey: crypto.randomUUID() }) });
      const checkout = new window.Razorpay({
        key: order.keyId, amount: order.amountPaise, currency: 'INR', name: 'SpotEarn', description: 'Wallet top-up', order_id: order.orderId,
        handler: async (result: any) => {
          try { await api('/payments/verify-booking-payment', { method: 'POST', body: JSON.stringify(result) }); await refreshProfile(); await queryClient.invalidateQueries({ queryKey: ['challenge-wallet-tx'] }); toast.success('Wallet topped up'); }
          catch (error: any) { toast.error(error.message || 'Top-up verification failed'); }
        },
        prefill: { contact: profile?.phone || '' }, theme: { color: '#3333CC' },
      });
      checkout.on('payment.failed', () => toast.error('Payment failed. Your wallet was not credited.'));
      checkout.open();
    } catch (error: any) { toast.error(error.message || 'Wallet top-up unavailable'); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Wallet</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Earnings & balance</h1></div>
      <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
        <section className="space-y-4">
          <Card className="p-5 sm:p-7"><Wallet size={20} className="text-primary"/><p className="mt-4 text-xs text-muted-foreground">Available wallet balance</p><p className="mt-1 text-4xl font-extrabold tracking-[-.05em]">₹{paiseToRupees(profile?.wallet_balance_paise)}</p>{profile?.role==='host'&&<div className="mt-4 border-t border-border pt-4"><p className="text-xs text-muted-foreground">Released host earnings</p><p className="mt-1 flex items-center gap-2 text-xl font-extrabold"><TrendingUp size={17} className="text-success"/> ₹{paiseToRupees(earningsQ.data||0)}</p><a href="/host/earnings" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary">Payouts and reports <ExternalLink size={12}/></a></div>}</Card>
          <Card className="p-5"><h2 className="font-extrabold">Add money</h2><p className="mt-1 text-xs text-muted-foreground">Wallet top-ups use Razorpay TEST mode in this challenge app.</p><div className="mt-4"><Label htmlFor="wallet-topup">Amount (Rs)</Label><Input id="wallet-topup" type="number" min="10" max="100000" step="10" value={amount} onChange={(event)=>setAmount(event.target.value)}/></div><Button className="mt-3 w-full" onClick={topUp} disabled={busy||!capabilitiesQ.data?.razorpayConfigured}>{busy?'Opening checkout…':<><CreditCard size={16}/> Top up with Razorpay</>}</Button>{!capabilitiesQ.data?.razorpayConfigured&&<p className="mt-2 text-[10px] text-muted-foreground">Payment credentials are not configured. Wallet balance remains usable for seeded/demo funds.</p>}</Card>
        </section>
        <Card className="p-5"><div className="flex items-center justify-between"><h2 className="font-extrabold">Transaction history</h2><span className="text-[10px] text-muted-foreground">Most recent 50</span></div>{transactionsQ.isLoading?<p className="mt-5 text-sm text-muted-foreground">Loading transactions…</p>:(transactionsQ.data||[]).length===0?<div className="mt-4"><EmptyState icon={<Wallet/>} title="No transactions yet" body="Wallet payments, refunds, and earnings appear here."/></div>:<div className="mt-3 divide-y divide-border/70">{(transactionsQ.data||[]).map((transaction:any)=><div key={transaction.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-xs font-bold">{transaction.reason||transaction.type}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatDateTime(transaction.created_at)}</p></div><strong className={transaction.credit_paise?'text-success':'text-foreground'}>{transaction.credit_paise?'+':'−'}₹{paiseToRupees(transaction.credit_paise||transaction.debit_paise)}</strong></div>)}</div>}</Card>
      </div>
    </AppShell>
  );
}
