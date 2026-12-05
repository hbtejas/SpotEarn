import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Download, Heart, LogOut, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Photo } from '@/components/photo';
import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { paiseToRupees } from '@/lib/format';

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

export default function ProfilePage() {
  const { profile, updateProfile, refreshProfile, logout, logoutAll, deleteAccount } = useAuth();
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState(profile?.name || '');
  const [vehicleNumber, setVehicleNumber] = useState(profile?.vehicle_number || '');
  const [topupAmount, setTopupAmount] = useState('500');
  const [topupBusy, setTopupBusy] = useState(false);
  const paymentCapsQ = useQuery({ queryKey: ['challenge-payment-capabilities'], queryFn: async () => await api('/payments/capabilities'), staleTime: 60000 });
  const favoritesQ = useQuery({ queryKey: ['challenge-favorites', profile?.id], enabled: Boolean(profile), queryFn: async () => {
    const { data: favoriteRows, error } = await supabase.from('favorites').select('spot_id').eq('user_id', profile!.id);
    if (error) throw error;
    const ids = (favoriteRows || []).map((row) => row.spot_id);
    if (!ids.length) return [];
    const { data: spots, error: spotsError } = await supabase.from('public_spots').select('id,title,area,photos,price_per_hour_paise').in('id', ids);
    if (spotsError) throw spotsError;
    const byId = new Map((spots || []).map((spot) => [spot.id, spot]));
    return ids.map((spot_id) => ({ spot_id, spots: byId.get(spot_id) })).filter((row) => row.spots);
  } });
  const savedQ = useQuery({ queryKey: ['challenge-saved-searches', profile?.id], enabled: Boolean(profile), queryFn: async () => {
    const { data, error } = await supabase.from('saved_searches').select('*').eq('user_id', profile!.id).eq('enabled', true).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  } });
  const txQ = useQuery({ queryKey: ['challenge-wallet-tx', profile?.id], enabled: Boolean(profile), queryFn: async () => {
    const { data, error } = await supabase.from('wallet_transactions').select('*').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(20);
    if (error) throw error;
    return data || [];
  } });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try { await updateProfile({ name: name.trim(), vehicle_number: vehicleNumber.trim() || null }); toast.success('Profile updated'); }
    catch (error: any) { toast.error(error.message || 'Could not update profile'); }
  };

  const topUpWallet = async () => {
    const amountPaise = Math.round(Number(topupAmount) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 1000 || amountPaise > 10000000) return toast.error('Top-up must be between ₹10 and ₹100,000.');
    if (!paymentCapsQ.data?.razorpayConfigured) return toast.error('Razorpay TEST keys are not configured on this Supabase project.');
    setTopupBusy(true);
    try {
      const loaded = await loadRazorpay();
      if (!loaded || !window.Razorpay) throw new Error('Razorpay Checkout could not load');
      const order = await api('/payments/create-topup-order', { method: 'POST', body: JSON.stringify({ amountPaise, idempotencyKey: crypto.randomUUID() }) });
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: 'INR',
        name: 'SpotEarn',
        description: 'Wallet top-up',
        order_id: order.orderId,
        handler: async (result: any) => {
          try {
            await api('/payments/verify-booking-payment', { method: 'POST', body: JSON.stringify(result) });
            await refreshProfile();
            await qc.invalidateQueries({ queryKey: ['challenge-wallet-tx', profile?.id] });
            toast.success('Wallet topped up');
          } catch (error: any) { toast.error(error.message || 'Top-up verification failed'); }
        },
        prefill: { contact: profile?.phone || '' },
        theme: { color: '#3333CC' },
      });
      checkout.on('payment.failed', () => toast.error('Payment failed. Your wallet was not credited.'));
      checkout.open();
    } catch (error: any) { toast.error(error.message || 'Top-up unavailable'); }
    finally { setTopupBusy(false); }
  };

  const exportData = async () => {
    if (!profile) return;
    const [bookings, payments, messages, reviews, disputes] = await Promise.all([
      supabase.from('bookings').select('*').or(`driver_id.eq.${profile.id},host_id.eq.${profile.id}`),
      supabase.from('payments').select('*').eq('user_id', profile.id),
      supabase.from('messages').select('*').eq('sender_id', profile.id),
      supabase.from('reviews').select('*').eq('from_user', profile.id),
      supabase.from('disputes').select('*').eq('raised_by', profile.id),
    ]);
    const data = { profile, bookings: bookings.data || [], payments: payments.data || [], messages: messages.data || [], reviews: reviews.data || [], disputes: disputes.data || [], exportedAt: new Date().toISOString() };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `spotearn-data-${profile.id}.json`; link.click(); URL.revokeObjectURL(url);
  };

  const removeFavorite = async (spotId: string) => {
    const { error } = await supabase.from('favorites').delete().eq('user_id', profile?.id).eq('spot_id', spotId);
    if (error) toast.error(error.message); else await qc.invalidateQueries({ queryKey: ['challenge-favorites'] });
  };
  const removeSaved = async (id: string) => {
    const { error } = await supabase.from('saved_searches').delete().eq('id', id).eq('user_id', profile?.id);
    if (error) toast.error(error.message); else await qc.invalidateQueries({ queryKey: ['challenge-saved-searches'] });
  };

  return (
    <AppShell>
      <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Account</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">{t('profile')}</h1></div>
      <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
        <section className="space-y-4">
          <Card className="p-5"><div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-full bg-primary text-lg font-black text-primary-foreground">{profile?.name.slice(0,1).toUpperCase()}</div><div><h2 className="font-extrabold">{profile?.name}</h2><p className="text-xs text-muted-foreground">{profile?.phone}</p></div></div><div className="mt-4 flex flex-wrap gap-2"><Badge variant="warning">{profile?.role}</Badge>{profile?.is_verified && <Badge variant="success"><ShieldCheck size={11}/> Verified</Badge>}</div><p className="mt-4 text-2xl font-extrabold text-primary">₹{paiseToRupees(profile?.wallet_balance_paise)}</p><p className="text-[10px] text-muted-foreground">Wallet balance</p><div className="mt-4 flex gap-2"><Input type="number" min="10" max="100000" step="10" value={topupAmount} onChange={(event)=>setTopupAmount(event.target.value)} aria-label="Wallet top-up amount in rupees"/><Button onClick={()=>void topUpWallet()} disabled={topupBusy||!paymentCapsQ.data?.razorpayConfigured}>{topupBusy?'Opening…':<><CreditCard size={15}/> Top up</>}</Button></div>{!paymentCapsQ.data?.razorpayConfigured&&<p className="mt-2 text-[10px] text-muted-foreground">Razorpay TEST top-up is unavailable until test keys are configured.</p>}</Card>
          <Card className="space-y-4 p-5"><h2 className="font-extrabold">Profile details</h2><form onSubmit={save} className="space-y-3"><div><Label htmlFor="profile-name">Name</Label><Input id="profile-name" value={name} onChange={(e)=>setName(e.target.value)}/></div><div><Label htmlFor="profile-vehicle">Vehicle number</Label><Input id="profile-vehicle" value={vehicleNumber} onChange={(e)=>setVehicleNumber(e.target.value)} placeholder="KA 01 AB 1234"/></div><Button className="w-full"><Save size={15}/> Save profile</Button></form></Card>

          <Card className="space-y-2 p-5"><h2 className="font-extrabold">Privacy and session</h2><Button variant="outline" className="w-full justify-start" onClick={exportData}><Download size={15}/> Export my data</Button><Button variant="outline" className="w-full justify-start" onClick={async()=>{await logoutAll();location.assign('/');}}><LogOut size={15}/> Log out everywhere</Button><Button variant="destructive" className="w-full justify-start" onClick={async()=>{if(confirm('Delete your account and personal data?')){await deleteAccount();location.assign('/');}}}><Trash2 size={15}/> Delete my account</Button></Card>
        </section>
        <section className="space-y-4">
          <Card className="p-5"><div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-extrabold"><Heart size={17} className="text-primary"/> Favorite spots</h2><Link to="/search" className="text-xs font-bold text-primary">Find more</Link></div>{(favoritesQ.data||[]).length===0?<p className="mt-4 text-sm text-muted-foreground">Save a parking spot to see it here.</p>:<div className="mt-4 grid gap-2 sm:grid-cols-2">{(favoritesQ.data||[]).map((row:any)=>{const spot=row.spots;return spot?<div key={row.spot_id} className="flex items-center gap-3 rounded-md border border-border p-3"><Link to={`/spot/${spot.id}`} className="flex min-w-0 flex-1 items-center gap-3"><Photo path={spot.photos?.[0]} alt={spot.title} className="h-12 w-12 rounded-md object-cover"/><div className="min-w-0"><p className="truncate text-xs font-bold">{spot.title}</p><p className="text-[10px] text-muted-foreground">{spot.area} · ₹{paiseToRupees(spot.price_per_hour_paise)}/hr</p></div></Link><button aria-label="Remove favorite" onClick={()=>void removeFavorite(row.spot_id)} className="p-2 text-muted-foreground hover:text-danger"><Trash2 size={14}/></button></div>:null;})}</div>}</Card>
          <Card className="p-5"><div className="flex items-center justify-between"><h2 className="font-extrabold">Saved search alerts</h2><Link to="/search" className="text-xs font-bold text-primary">Save a search</Link></div>{(savedQ.data||[]).length===0?<p className="mt-4 text-sm text-muted-foreground">Get notified when a matching spot is listed.</p>:<div className="mt-4 space-y-2">{(savedQ.data||[]).map((search:any)=><div key={search.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-3"><div><p className="text-xs font-bold">{search.label}</p><p className="mt-1 text-[10px] text-muted-foreground">{search.filters?.q||'Any area'} · Bengaluru</p></div><button aria-label="Remove saved search" onClick={()=>void removeSaved(search.id)} className="p-2 text-muted-foreground hover:text-danger"><Trash2 size={14}/></button></div>)}</div>}</Card>
          <Card className="p-5"><h2 className="font-extrabold">Recent wallet activity</h2><div className="mt-3 space-y-2">{(txQ.data||[]).slice(0,6).map((tx:any)=><div key={tx.id} className="flex justify-between border-b border-border/60 py-2 text-xs"><span className="text-muted-foreground">{tx.reason||tx.type}</span><strong className={tx.credit_paise?'text-success':''}>{tx.credit_paise?'+':'−'}₹{paiseToRupees(tx.credit_paise||tx.debit_paise)}</strong></div>)}</div></Card>
        </section>
      </div>
    </AppShell>
  );
}
