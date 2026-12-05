import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Clock3, Download, Leaf, MapPin, ParkingSquare, TrendingDown, Users } from 'lucide-react';
import jsPDF from 'jspdf';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/skeleton';
import { ParkingMap } from '@/components/parking-map';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { paiseToRupees } from '@/lib/format';
import type { PublicSpot } from '@/lib/types';

export default function GovPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const metricsQ = useQuery({ queryKey: ['challenge-gov-metrics'], queryFn: async () => {
    const { data, error } = await supabase.rpc('gov_metrics');
    if (error) throw error;
    return data;
  }, enabled: profile?.role === 'gov' || profile?.role === 'admin', refetchInterval: 30000 });
  const spotsQ = useQuery({ queryKey: ['challenge-gov-spots'], queryFn: async () => {
    const { data, error } = await supabase.from('public_spots').select('*').eq('city', 'Bengaluru').limit(500);
    if (error) throw error;
    return data as PublicSpot[];
  }, enabled: profile?.role === 'gov' || profile?.role === 'admin', refetchInterval: 30000 });

  useEffect(() => {
    const channel = supabase.channel('challenge-gov-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'public_spot_signals' }, () => { void queryClient.invalidateQueries({ queryKey: ['challenge-gov-spots'] }); void queryClient.invalidateQueries({ queryKey: ['challenge-gov-metrics'] }); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [queryClient]);

  const metrics = metricsQ.data;
  const areas = metrics?.area_table || [];
  const topHotspots = metrics?.top_hotspots || [];
  const bookingsByDay = metrics?.bookings_by_day || [];
  const occupancyByHour = metrics?.occupancy_by_hour || [];
  const exportPdf = () => {
    if (!metrics) return;
    const pdf = new jsPDF();
    pdf.setFillColor(51,51,204); pdf.rect(0,0,210,35,'F');
    pdf.setTextColor(255,255,255); pdf.setFontSize(22); pdf.text('SpotEarn | Bengaluru mobility pilot',15,22);
    pdf.setTextColor(31,31,31); pdf.setFontSize(12);
    const lines = [
      `Generated: ${new Date(metrics.generated_at || Date.now()).toLocaleString('en-IN')}`,
      `Approved spots: ${metrics.total_spots}`,
      `Live bookings today: ${metrics.live_bookings}`,
      `Completed bookings: ${metrics.completed_bookings}`,
      `Hours parked: ${metrics.hours_parked}`,
      `Estimated search hours saved: ${metrics.hours_saved}`,
      `Assumed search time saved per booking: ${metrics.avg_search_minutes_saved} minutes`,
      `Estimated fuel saved: ${metrics.fuel_saved_litres} L`,
      `Estimated CO2 avoided: ${metrics.co2_saved_kg} kg`,
      `Estimated traffic reduction: ${metrics.traffic_reduction_pct}%`,
      `Host earnings paid: Rs ${paiseToRupees(metrics.earnings_paid_paise)}`,
      '', 'Top pilot hotspots:',
      ...topHotspots.slice(0,5).map((area:any)=>`${area.area}: ${area.bookings} bookings`),
      '', 'Pilot area summary (not official BBMP ward codes):',
      ...areas.slice(0,12).map((area:any)=>`${area.area}: ${area.spots} spots, ${area.bookings} bookings`),
      '', 'Estimates use configurable pilot assumptions and are not independently verified.'
    ];
    let y=50; for (const line of lines) { pdf.text(String(line),15,y); y+=8; if(y>275){pdf.addPage();y=20;} }
    pdf.save('spotearn-bengaluru-pilot-impact.pdf');
  };

  if (profile?.role !== 'gov' && profile?.role !== 'admin') return <AppShell><Card className="p-8 text-center"><h1 className="text-xl font-extrabold">Government access required</h1><p className="mt-2 text-sm text-muted-foreground">This dashboard shows aggregated mobility impact only.</p></Card></AppShell>;

  return (
    <AppShell>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">BBMP · Karnataka</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Bengaluru parking impact</h1><p className="mt-2 text-sm text-muted-foreground">Aggregated pilot metrics. No personal phone, wallet, or booking details shown.</p></div><div className="flex items-center gap-2"><Badge variant="success"><span className="mr-1 inline-block h-2 w-2 animate-pulse-dot rounded-full bg-success"/>Live data</Badge><button onClick={exportPdf} className="grid h-11 w-11 place-items-center rounded-md border border-border bg-secondary" aria-label="Export impact PDF"><Download size={18}/></button></div></div>
      {metricsQ.isLoading && <div className="grid min-h-40 place-items-center"><Spinner className="text-primary"/></div>}
      {metricsQ.error && <Card className="p-5 text-sm text-danger">Could not load city metrics. Check the Supabase role and function permissions.</Card>}
      {metrics && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[[ParkingSquare,'Total spots listed',metrics.total_spots,''],[Users,'Live bookings today',metrics.live_bookings,''],[Clock3,'Search saved per booking',metrics.avg_search_minutes_saved,'min'],[TrendingDown,'Estimated hours saved',metrics.hours_saved,'h'],[Leaf,'Estimated CO₂ avoided',metrics.co2_saved_kg,'kg']].map(([Icon,label,value,unit]:any)=><Card key={label} className="p-4 sm:p-5"><Icon size={17} className="text-primary"/><p className="mt-3 text-[10px] text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-extrabold">{Number(value||0).toLocaleString('en-IN')}<span className="ml-1 text-xs text-muted-foreground">{unit}</span></p></Card>)}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
          <Card className="p-4"><div className="flex justify-between"><div><h2 className="font-extrabold">Live occupancy map</h2><p className="text-[10px] text-muted-foreground">Approved public listings</p></div><MapPin size={17} className="text-primary"/></div><div className="mt-3"><ParkingMap spots={spotsQ.data||[]} height="420px"/></div></Card>
          <Card className="p-4"><h2 className="font-extrabold">Spots and bookings by area</h2><p className="mt-1 text-[10px] text-muted-foreground">Aggregated across the pilot zones</p><div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={areas}><CartesianGrid stroke="#E6E6E6" vertical={false}/><XAxis dataKey="area" tick={{fill:'#666666',fontSize:9}} interval={0} angle={-15} textAnchor="end" height={48}/><YAxis tick={{fill:'#666666',fontSize:10}}/><Tooltip contentStyle={{background:'#FFFFFF',border:'1px solid #D2DFF9',borderRadius:12}}/><Bar dataKey="spots" fill="#3333CC" radius={[4,4,0,0]}/><Bar dataKey="bookings" fill="#496D21" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div><div className="mt-4 space-y-2">{areas.slice(0,8).map((area:any)=><div key={area.area} className="flex justify-between border-b border-border/60 py-2 text-xs"><span>{area.area}</span><span className="text-muted-foreground">{area.spots} spots · {area.bookings} bookings</span></div>)}</div></Card>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h2 className="font-extrabold">Bookings per day</h2><p className="mt-1 text-[10px] text-muted-foreground">Last 30 days in Bengaluru</p><div className="mt-4 h-56">{bookingsByDay.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={bookingsByDay}><CartesianGrid stroke="#E6E6E6" vertical={false}/><XAxis dataKey="day" tick={{fill:'#666666',fontSize:9}}/><YAxis tick={{fill:'#666666',fontSize:10}}/><Tooltip contentStyle={{background:'#FFFFFF',border:'1px solid #D2DFF9',borderRadius:12}}/><Line type="monotone" dataKey="bookings" stroke="#3333CC" strokeWidth={2} dot={false}/></LineChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-xs text-muted-foreground">No completed booking trend yet.</div>}</div></Card>
          <Card className="p-4"><h2 className="font-extrabold">Occupancy by start hour</h2><p className="mt-1 text-[10px] text-muted-foreground">Active and completed bookings</p><div className="mt-4 h-56">{occupancyByHour.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={occupancyByHour}><CartesianGrid stroke="#E6E6E6" vertical={false}/><XAxis dataKey="hour" tick={{fill:'#666666',fontSize:10}}/><YAxis tick={{fill:'#666666',fontSize:10}}/><Tooltip contentStyle={{background:'#FFFFFF',border:'1px solid #D2DFF9',borderRadius:12}}/><Bar dataKey="bookings" fill="#496D21" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-xs text-muted-foreground">No occupancy data yet.</div>}</div></Card>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3"><Card className="p-4"><p className="text-[10px] text-muted-foreground">Estimated fuel saved</p><p className="mt-1 text-xl font-extrabold">{metrics.fuel_saved_litres} L</p></Card><Card className="p-4"><p className="text-[10px] text-muted-foreground">Estimated traffic reduction</p><p className="mt-1 text-xl font-extrabold">{metrics.traffic_reduction_pct}%</p></Card><Card className="p-4"><p className="text-[10px] text-muted-foreground">Earnings paid to citizens</p><p className="mt-1 text-xl font-extrabold">₹{paiseToRupees(metrics.earnings_paid_paise)}</p></Card></div>
        <p className="mt-4 text-[10px] leading-5 text-muted-foreground">Impact estimates use configured assumptions: 20 minutes saved per completed booking, 0.7 litres of fuel per saved hour, and 0.8 kg CO₂ per saved hour. These are pilot estimates, not independently verified measurements.</p>
      </>}
    </AppShell>
  );
}
