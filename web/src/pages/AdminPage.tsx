import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Ban, CheckCircle2, CreditCard, ShieldCheck, Users, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { Spinner, Skeleton } from '@/components/ui/skeleton';
import { ParkingMap } from '@/components/parking-map';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { paiseToRupees } from '@/lib/format';
import type { PublicSpot } from '@/lib/types';

export default function AdminPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('overview');
  const [search, setSearch] = useState('');
  const [utr, setUtr] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);

  const statsQ = useQuery({ queryKey: ['challenge-admin-stats'], enabled: profile?.role==='admin', queryFn: async () => {
    const [users,spots,pending,bookings,payments,disputes] = await Promise.all([
      supabase.from('profiles').select('id',{count:'exact',head:true}),
      supabase.from('spots').select('id',{count:'exact',head:true}),
      supabase.from('spots').select('id',{count:'exact',head:true}).eq('status','pending'),
      supabase.from('bookings').select('*').in('status',['confirmed','checked_in']).limit(500),
      supabase.from('payments').select('amount_paise,created_at,status,purpose').eq('status','released').limit(1000),
      supabase.from('disputes').select('id',{count:'exact',head:true}).eq('status','open'),
    ]);
    for (const result of [users,spots,pending,bookings,payments,disputes]) if (result.error) throw result.error;
    const today = new Date().toISOString().slice(0,10);
    const revenue = (payments.data||[]).filter((payment:any)=>payment.purpose==='booking'&&payment.created_at?.startsWith(today)).reduce((sum:number,payment:any)=>sum+Number(payment.amount_paise||0),0);
    return { users:users.count||0,spots:spots.count||0,pending:pending.count||0,bookings:bookings.data||[],revenue,disputes:disputes.count||0,payments:payments.data||[] };
  }});
  const spotsQ = useQuery({ queryKey:['challenge-admin-spots',tab], enabled:profile?.role==='admin'&&tab==='spots', queryFn:async()=>{
    const {data,error}=await supabase.from('spots').select('*').eq('city','Bengaluru').order('created_at',{ascending:false}).limit(100);
    if(error) throw error; return data||[];
  }});
  const bookingsQ = useQuery({ queryKey:['challenge-admin-bookings'], enabled:profile?.role==='admin'&&tab==='bookings', queryFn:async()=>{
    const {data,error}=await supabase.from('bookings').select('*').eq('city','Bengaluru').order('created_at',{ascending:false}).limit(100);
    if(error) throw error; return data||[];
  }});
  const usersQ = useQuery({ queryKey:['challenge-admin-users',search], enabled:profile?.role==='admin'&&tab==='users', queryFn:async()=>{
    let query=supabase.from('profiles').select('id,name,phone,role,is_verified,blocked,wallet_balance_paise,created_at').order('created_at',{ascending:false}).limit(100);
    if(search.trim()) query=query.ilike('name',`%${search.trim()}%`);
    const {data,error}=await query; if(error) throw error; return data||[];
  }});
  const disputesQ = useQuery({ queryKey:['challenge-admin-disputes'], enabled:profile?.role==='admin'&&tab==='disputes', queryFn:async()=>{
    const {data,error}=await supabase.from('disputes').select('*').order('created_at',{ascending:false}).limit(100);
    if(error) throw error; return data||[];
  }});
  const payoutsQ = useQuery({ queryKey:['challenge-admin-payouts'], enabled:profile?.role==='admin'&&tab==='payouts', queryFn:async()=>{
    const {data,error}=await supabase.from('payouts').select('*').order('created_at',{ascending:false}).limit(100);
    if(error) throw error; return data||[];
  }});
  const auditQ = useQuery({ queryKey:['challenge-admin-ledger'], enabled:profile?.role==='admin'&&tab==='audit', queryFn:async()=>{
    const {data,error}=await supabase.from('admin_logs').select('*').order('created_at',{ascending:false}).limit(100);
    if(error) throw error; return data||[];
  }});
  const riskQ = useQuery({ queryKey:['challenge-admin-risk'], enabled:profile?.role==='admin'&&tab==='risk', queryFn:async()=>{
    const {data,error}=await supabase.rpc('admin_risk_signals');
    if(error) throw error; return data;
  }});
  const mapSpotsQ = useQuery({ queryKey:['challenge-admin-map'], enabled:profile?.role==='admin'&&tab==='overview', queryFn:async()=>{
    const {data,error}=await supabase.from('public_spots').select('*').eq('city','Bengaluru').limit(200);
    if(error) throw error; return data as PublicSpot[];
  }});

  useEffect(()=>{
    if(profile?.role!=='admin') return;
    const channel=supabase.channel('challenge-admin-live')
      .on('postgres_changes',{event:'*',schema:'public',table:'spots'},()=>{void queryClient.invalidateQueries({queryKey:['challenge-admin-stats']});void queryClient.invalidateQueries({queryKey:['challenge-admin-spots']});void queryClient.invalidateQueries({queryKey:['challenge-admin-map']});})
      .on('postgres_changes',{event:'*',schema:'public',table:'bookings'},()=>{void queryClient.invalidateQueries({queryKey:['challenge-admin-stats']});void queryClient.invalidateQueries({queryKey:['challenge-admin-bookings']});})
      .subscribe();
    return()=>{void supabase.removeChannel(channel);};
  },[profile?.role,queryClient]);

  const monthlyChart=useMemo(()=>{
    const rows=new Map<string,number>();
    for(const payment of statsQ.data?.payments||[]){const key=new Date(payment.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'});rows.set(key,(rows.get(key)||0)+Number(payment.amount_paise||0)/100);}
    return [...rows.entries()].map(([day,revenue])=>({day,revenue})).slice(-14);
  },[statsQ.data?.payments]);

  const action=async (fn:()=>Promise<any>,message:string)=>{setBusy(true);try{const result=await fn();if(result?.error)throw result.error;toast.success(message);await Promise.all([queryClient.invalidateQueries({queryKey:['challenge-admin-stats']}),queryClient.invalidateQueries({queryKey:['challenge-admin-spots']}),queryClient.invalidateQueries({queryKey:['challenge-admin-disputes']}),queryClient.invalidateQueries({queryKey:['challenge-admin-users']})]);}catch(error:any){toast.error(error.message||'Action failed');}finally{setBusy(false);}};
  const changeSpot=async(id:string,status:'approved'|'rejected')=>action(async()=>supabase.rpc('admin_review_spot',{p_spot_id:id,p_status:status,p_reason:status==='rejected'?'Listing needs corrections':null}),`Spot ${status}`);
  const blockUser=async(id:string,blocked:boolean)=>action(async()=>supabase.rpc('admin_block_user',{p_user_id:id,p_blocked:blocked}),blocked?'User blocked':'User unblocked');
  const resolveDispute=async(id:string)=>action(async()=>supabase.rpc('resolve_dispute',{p_dispute_id:id,p_status:'resolved',p_refund_paise:0,p_note:'Resolved by platform support'}),'Dispute resolved');
  const payoutAction=async(id:string,actionName:string,reference?:string)=>action(async()=>supabase.rpc('admin_transition_payout',{p_payout_id:id,p_action:actionName,p_reference:reference||null}),`Payout ${actionName}`);

  if(profile?.role!=='admin') return <AppShell><Card className="mx-auto max-w-lg p-7 text-center"><ShieldCheck size={30} className="mx-auto text-primary"/><h1 className="mt-3 text-2xl font-extrabold">Admin access required</h1><p className="mt-2 text-sm text-muted-foreground">Use the configured Supabase admin account.</p><Button className="mt-5" onClick={()=>navigate('/auth')}>Sign in</Button></Card></AppShell>;

  const stats=statsQ.data;
  return (
    <AppShell>
      <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Operations</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Admin dashboard</h1></div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="no-scrollbar max-w-full overflow-x-auto"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="spots">Approvals</TabsTrigger><TabsTrigger value="bookings">Bookings</TabsTrigger><TabsTrigger value="disputes">Disputes</TabsTrigger><TabsTrigger value="users">Users</TabsTrigger><TabsTrigger value="payouts">Payouts</TabsTrigger><TabsTrigger value="risk">Risk signals</TabsTrigger><TabsTrigger value="audit">Audit</TabsTrigger></TabsList>
        <TabsContent value="overview" className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[['Users',stats?.users],['Spots',stats?.spots],['Pending approvals',stats?.pending],['Live bookings',stats?.bookings.length]].map(([label,value]:any)=><Card key={label} className="p-4"><p className="text-[10px] text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-extrabold">{statsQ.isLoading?'—':value}</p></Card>)}</div>
          <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]"><Card className="p-4"><div className="flex justify-between"><div><h2 className="font-extrabold">Live Bengaluru occupancy</h2><p className="text-[10px] text-muted-foreground">Approved, listed public spots</p></div><Badge variant="success">Live</Badge></div><div className="mt-3"><ParkingMap spots={mapSpotsQ.data||[]} height="360px"/></div></Card><Card className="p-5"><h2 className="font-extrabold">Revenue trend</h2><p className="mt-1 text-xs text-muted-foreground">Released booking payments</p>{monthlyChart.length?<div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={monthlyChart}><CartesianGrid stroke="#E6E6E6" vertical={false}/><XAxis dataKey="day" tick={{fill:'#666666',fontSize:10}}/><YAxis tick={{fill:'#666666',fontSize:10}}/><Tooltip contentStyle={{background:'#FFFFFF',border:'1px solid #D2DFF9',borderRadius:12}}/><Bar dataKey="revenue" fill="#3333CC" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div>:<p className="mt-12 text-center text-sm text-muted-foreground">No released payments yet.</p>}</Card></div>
        </TabsContent>
        <TabsContent value="spots" className="mt-4 space-y-3">{spotsQ.isLoading&&<Skeleton className="h-28 rounded-xl"/>}{(spotsQ.data||[]).filter((spot:any)=>spot.status==='pending').map((spot:any)=><Card key={spot.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{spot.title}</p><p className="text-xs text-muted-foreground">{spot.area} · {spot.building_name||'Private spot'} · capacity {spot.capacity}</p></div><div className="flex gap-2"><Button size="sm" variant="success" disabled={busy} onClick={()=>void changeSpot(spot.id,'approved')}><CheckCircle2 size={14}/> Approve</Button><Button size="sm" variant="destructive" disabled={busy} onClick={()=>void changeSpot(spot.id,'rejected')}><XCircle size={14}/> Reject</Button></div></Card>)}{spotsQ.data?.filter((spot:any)=>spot.status==='pending').length===0&&<EmptyState title="No pending listings" body="New host listings will appear here for review."/>}</TabsContent>
        <TabsContent value="bookings" className="mt-4 space-y-2">{(bookingsQ.data||[]).map((booking:any)=><Card key={booking.id} className="flex flex-wrap justify-between gap-3 p-4"><div><p className="font-bold">{booking.status.replace('_',' ')} · {booking.type}</p><p className="text-xs text-muted-foreground">{booking.start_time} → {booking.end_time}</p></div><p className="font-extrabold text-primary">₹{paiseToRupees(booking.total_amount_paise)}</p></Card>)}</TabsContent>
        <TabsContent value="disputes" className="mt-4 space-y-3">{(disputesQ.data||[]).map((dispute:any)=><Card key={dispute.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{dispute.reason}</p><p className="text-xs text-muted-foreground">{dispute.details||'No details'} · {dispute.status}</p></div>{dispute.status==='open'&&<Button size="sm" onClick={()=>void resolveDispute(dispute.id)} disabled={busy}>Resolve</Button>}</Card>)}</TabsContent>
        <TabsContent value="users" className="mt-4 space-y-3"><Input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search user name" aria-label="Search users"/>{(usersQ.data||[]).map((user:any)=><Card key={user.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{user.name} · {user.role}</p><p className="text-xs text-muted-foreground">{user.phone} · wallet ₹{paiseToRupees(user.wallet_balance_paise)}</p></div><Button size="sm" variant={user.blocked?'outline':'destructive'} onClick={()=>void blockUser(user.id,!user.blocked)} disabled={busy}>{user.blocked?'Unblock':'Block'}</Button></Card>)}</TabsContent>
        <TabsContent value="payouts" className="mt-4 space-y-3">{(payoutsQ.data||[]).map((payout:any)=><Card key={payout.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">₹{paiseToRupees(payout.amount_paise)} · {payout.vpa}</p><p className="text-xs text-muted-foreground">{payout.status} {payout.utr?`· ${payout.utr}`:''}</p></div><div className="flex gap-2">{payout.status==='requested'&&<Button size="sm" onClick={()=>void payoutAction(payout.id,'approve')}>Approve</Button>}{payout.status==='approved'&&<Button size="sm" onClick={()=>{const utr=window.prompt('Enter UTR');if(utr)void payoutAction(payout.id,'paid',utr);}}>Mark paid</Button>}{['requested','approved','processing'].includes(payout.status)&&<Button size="sm" variant="destructive" onClick={()=>void payoutAction(payout.id,'reject','Rejected by admin')}>Reject</Button>}</div></Card>)}</TabsContent>
        <TabsContent value="risk" className="mt-4 space-y-4">
          <Card className="p-5"><div className="flex items-center gap-2"><AlertTriangle size={18} className="text-warning"/><div><h2 className="font-extrabold">Explainable risk signals</h2><p className="text-[10px] text-muted-foreground">Signals support human review only. They never auto-block users.</p></div></div>
            {riskQ.isLoading&&<p className="mt-4 text-xs text-muted-foreground">Checking recent activity…</p>}
            {riskQ.error&&<p className="mt-4 text-xs text-danger">Risk signals are unavailable.</p>}
            {riskQ.data&&<div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{[["Duplicate UTRs",riskQ.data.duplicate_utrs?.length||0],["Frequent cancellations",riskQ.data.frequent_cancellations?.length||0],["Refund-heavy users",riskQ.data.refund_heavy_users?.length||0],["Locked accounts",riskQ.data.locked_accounts||0],["Failed login signals",riskQ.data.failed_logins?.length||0],["Stale disputes",riskQ.data.stale_disputes?.length||0]].map(([label,count]:any)=><div key={label} className="rounded-md border border-border p-3"><p className="text-[10px] text-muted-foreground">{label}</p><p className={`mt-1 text-xl font-extrabold ${count?'text-warning':'text-accent'}`}>{count}</p></div>)}</div>}
          </Card>
          {riskQ.data?.frequent_cancellations?.length>0&&<Card className="p-5"><h3 className="font-bold">Frequent cancellations</h3><div className="mt-3 space-y-2">{riskQ.data.frequent_cancellations.map((item:any)=><p key={item.driver_id} className="text-xs">{item.name||item.phone} · {item.count} cancellations in 30 days</p>)}</div></Card>}
          {riskQ.data?.refund_heavy_users?.length>0&&<Card className="p-5"><h3 className="font-bold">Refund-heavy accounts</h3><div className="mt-3 space-y-2">{riskQ.data.refund_heavy_users.map((item:any)=><p key={item.user_id} className="text-xs">{item.name||item.phone} · {item.count} refunds · ₹{paiseToRupees(item.refund_paise)}</p>)}</div></Card>}
          {riskQ.data?.stale_disputes?.length>0&&<Card className="p-5"><h3 className="font-bold">Disputes older than 24 hours</h3><div className="mt-3 space-y-2">{riskQ.data.stale_disputes.map((item:any)=><p key={item.id} className="text-xs">{item.reason} · {item.created_at}</p>)}</div></Card>}
        </TabsContent>
        <TabsContent value="audit" className="mt-4 space-y-2">{(auditQ.data||[]).map((entry:any)=><Card key={entry.id} className="p-3"><p className="text-xs font-bold">{entry.action} · {entry.resource_type}</p><p className="mt-1 text-[10px] text-muted-foreground">{entry.created_at} · {entry.request_id}</p></Card>)}</TabsContent>
      </Tabs>
    </AppShell>
  );
}
