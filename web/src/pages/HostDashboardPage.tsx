import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, BarChart3, Building2, CirclePlus, Clock3, IndianRupee, Power, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { Spinner, Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatDateTime, paiseToRupees } from '@/lib/format';

export default function HostDashboardPage({ initialTab = 'overview' }: { initialTab?: string }) {
  const { profile, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState(initialTab);
  const [payoutAmount, setPayoutAmount] = useState('100');
  const [vpa, setVpa] = useState('');
  const [busy, setBusy] = useState(false);
  const isHost = profile?.role === 'host' || profile?.role === 'admin';

  const spotsQ = useQuery({ queryKey: ['challenge-host-spots', profile?.id], enabled: Boolean(profile && isHost), queryFn: async () => {
    const { data, error } = await supabase.from('spots').select('*').eq('city','Bengaluru').eq('host_id', profile!.id).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  } });
  const bookingsQ = useQuery({ queryKey: ['challenge-host-bookings', profile?.id], enabled: Boolean(profile && isHost), queryFn: async () => {
    const { data, error } = await supabase.from('bookings').select('*').eq('city','Bengaluru').eq('host_id', profile!.id).order('start_time', { ascending: true }).limit(50);
    if (error) throw error;
    return data || [];
  } });
  const txQ = useQuery({ queryKey: ['challenge-host-wallet-tx', profile?.id], enabled: Boolean(profile && isHost), queryFn: async () => {
    const { data, error } = await supabase.from('wallet_transactions').select('*').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(30);
    if (error) throw error;
    return data || [];
  } });

  useEffect(() => {
    if (!profile || !isHost) return;
    const channel = supabase.channel(`host-dashboard:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spots', filter: `host_id=eq.${profile.id}` }, () => queryClient.invalidateQueries({ queryKey: ['challenge-host-spots', profile.id] }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `host_id=eq.${profile.id}` }, () => queryClient.invalidateQueries({ queryKey: ['challenge-host-bookings', profile.id] }))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wallet_transactions', filter: `user_id=eq.${profile.id}` }, () => queryClient.invalidateQueries({ queryKey: ['challenge-host-wallet-tx', profile.id] }))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [profile?.id, isHost, queryClient]);

  const completed = (bookingsQ.data || []).filter((booking: any) => booking.status === 'checked_out');
  const earnings = completed.reduce((sum: number, booking: any) => sum + Number(booking.host_earning_paise || 0), 0);
  const chartData = useMemo(() => {
    const rows = new Map<string, number>();
    for (const booking of completed) {
      const key = new Date(booking.checked_out_at || booking.end_time).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      rows.set(key, (rows.get(key) || 0) + Number(booking.host_earning_paise || 0) / 100);
    }
    return [...rows.entries()].map(([date, value]) => ({ date, value })).slice(-14);
  }, [completed]);
  const today = (bookingsQ.data || []).filter((booking: any) => new Date(booking.start_time).toDateString() === new Date().toDateString());

  const toggleSpot = async (spot: any) => {
    const { error } = await supabase.rpc('set_spot_listed', { p_spot_id: spot.id, p_is_listed: !spot.is_listed });
    if (error) toast.error(error.message); else { toast.success(spot.is_listed ? 'Spot is off the map' : 'Spot is live on the map'); await queryClient.invalidateQueries({ queryKey: ['challenge-host-spots', profile?.id] }); }
  };

  const becomeHost = async () => {
    setBusy(true);
    try { const { error } = await supabase.rpc('set_current_role', { p_role: 'host' }); if (error) throw error; toast.success('Host tools enabled'); await refreshProfile(); }
    catch (error: any) { toast.error(error.message || 'Could not enable host tools'); }
    finally { setBusy(false); }
  };

  const requestPayout = async (event: React.FormEvent) => {
    event.preventDefault();
    const amountPaise = Math.round(Number(payoutAmount) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 10000) return toast.error('Minimum payout is ₹100.');
    setBusy(true);
    const { error } = await supabase.rpc('request_payout', { p_amount_paise: amountPaise, p_vpa: vpa });
    if (error) toast.error(error.message); else { toast.success('Payout request submitted'); setVpa(''); await refreshProfile(); await queryClient.invalidateQueries({ queryKey: ['challenge-host-wallet-tx', profile?.id] }); }
    setBusy(false);
  };

  if (!isHost) return <AppShell><Card className="mx-auto max-w-xl p-7 text-center"><Building2 size={30} className="mx-auto text-primary" /><h1 className="mt-3 text-2xl font-extrabold">Turn an empty spot into income</h1><p className="mt-2 text-sm text-muted-foreground">Create a host profile to list parking and manage bookings.</p><Button className="mt-5" onClick={becomeHost} disabled={busy}>{busy ? <Spinner /> : 'Become a host'} <ArrowRight size={16} /></Button></Card></AppShell>;

  return (
    <AppShell>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Host dashboard</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Welcome, {profile?.name.split(' ')[0]}</h1></div><div className="flex gap-2"><Link to="/host/bulk"><Button variant="outline"><Building2 size={15} /> Office bulk mode</Button></Link><Link to="/host/add"><Button><CirclePlus size={16} /> Add spot</Button></Link></div></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4"><Wallet size={16} className="text-primary" /><p className="mt-3 text-[10px] text-muted-foreground">Wallet balance</p><p className="text-2xl font-extrabold">₹{paiseToRupees(profile?.wallet_balance_paise)}</p></Card>
        <Card className="p-4"><IndianRupee size={16} className="text-success" /><p className="mt-3 text-[10px] text-muted-foreground">Earned this month</p><p className="text-2xl font-extrabold">₹{paiseToRupees(earnings)}</p></Card>
        <Card className="p-4"><Building2 size={16} className="text-primary" /><p className="mt-3 text-[10px] text-muted-foreground">My spots</p><p className="text-2xl font-extrabold">{spotsQ.data?.length || 0}</p></Card>
        <Card className="p-4"><Clock3 size={16} className="text-primary" /><p className="mt-3 text-[10px] text-muted-foreground">Today's bookings</p><p className="text-2xl font-extrabold">{today.length}</p></Card>
      </div>
      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="spots">My spots</TabsTrigger><TabsTrigger value="bookings">Bookings</TabsTrigger><TabsTrigger value="earnings">Earnings</TabsTrigger></TabsList>
        <TabsContent value="overview" className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
          <Card className="p-5"><div className="flex items-center justify-between"><div><h2 className="font-extrabold">Earnings trend</h2><p className="text-xs text-muted-foreground">Host earnings after the platform fee</p></div><BarChart3 size={18} className="text-primary" /></div>{chartData.length ? <div className="mt-5 h-56"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="hostEarnChallenge" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3333CC" stopOpacity={.35}/><stop offset="100%" stopColor="#3333CC" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#E6E6E6" vertical={false}/><XAxis dataKey="date" tick={{fill:'#666666',fontSize:10}} axisLine={false} tickLine={false}/><YAxis tick={{fill:'#666666',fontSize:10}} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:'#FFFFFF',border:'1px solid #D2DFF9',borderRadius:12}}/><Area dataKey="value" stroke="#3333CC" fill="url(#hostEarnChallenge)" strokeWidth={2}/></AreaChart></ResponsiveContainer></div> : <div className="grid h-56 place-items-center text-sm text-muted-foreground">Earnings will appear after your first completed booking.</div>}</Card>
          <Card className="p-5"><h2 className="font-extrabold">Request payout</h2><p className="mt-1 text-xs text-muted-foreground">Manual payout requests are reviewed by finance.</p><form onSubmit={requestPayout} className="mt-4 space-y-3"><div><Label htmlFor="payout-amount">Amount (Rs)</Label><Input id="payout-amount" type="number" min="100" step="1" value={payoutAmount} onChange={(event) => setPayoutAmount(event.target.value)} /></div><div><Label htmlFor="payout-vpa">UPI ID</Label><Input id="payout-vpa" value={vpa} onChange={(event) => setVpa(event.target.value)} placeholder="name@bank" /></div><Button className="w-full" disabled={busy}>{busy ? <Spinner /> : 'Request payout'}</Button></form></Card>
        </TabsContent>
        <TabsContent value="spots" className="mt-4 space-y-3">{spotsQ.isLoading && <Skeleton className="h-28 rounded-xl" />}{(spotsQ.data || []).map((spot: any) => <Card key={spot.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{spot.title}</p><p className="mt-1 text-xs text-muted-foreground">{spot.area} · ₹{paiseToRupees(spot.price_per_hour_paise)}/hr · {spot.status}</p></div><div className="flex items-center gap-3"><Badge variant={spot.is_listed ? 'success' : 'secondary'}>{spot.is_listed ? 'LISTED' : 'NOT LISTED'}</Badge><Switch checked={spot.is_listed} onCheckedChange={() => toggleSpot(spot)} aria-label={`Toggle ${spot.title}`} /></div></Card>)}{spotsQ.data?.length === 0 && <EmptyState title="No spots yet" body="Add your first parking space to start earning." action={<Link to="/host/add"><Button>Add spot</Button></Link>} />}</TabsContent>
        <TabsContent value="bookings" className="mt-4 space-y-3">{bookingsQ.isLoading && <Skeleton className="h-28 rounded-xl" />}{(bookingsQ.data || []).map((booking: any) => <Card key={booking.id} className="flex items-center justify-between gap-3 p-4"><div><p className="font-bold">{booking.status.replace('_',' ')}</p><p className="mt-1 text-xs text-muted-foreground">{formatDateTime(booking.start_time)} – {formatDateTime(booking.end_time)}</p></div><strong className="text-primary">₹{paiseToRupees(booking.host_earning_paise)}</strong></Card>)}</TabsContent>
        <TabsContent value="earnings" className="mt-4"><Card className="p-5"><h2 className="font-extrabold">Wallet transactions</h2><div className="mt-4 space-y-2">{(txQ.data || []).map((tx: any) => <div key={tx.id} className="flex justify-between border-b border-border/60 py-2 text-xs"><span className="text-muted-foreground">{tx.reason || tx.type} · {formatDateTime(tx.created_at)}</span><strong className={tx.credit_paise ? 'text-success' : ''}>{tx.credit_paise ? '+' : '−'}₹{paiseToRupees(tx.credit_paise || tx.debit_paise)}</strong></div>)}</div></Card></TabsContent>
      </Tabs>
    </AppShell>
  );
}
