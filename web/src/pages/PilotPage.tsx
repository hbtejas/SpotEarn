import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, CheckCircle2, Clock3, Leaf, MapPin, Users } from 'lucide-react';
import jsPDF from 'jspdf';
import { Link } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { paiseToRupees } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

const streets = [
  { name: 'Koramangala 5th Block', detail: 'Retail and restaurant parking pressure' },
  { name: 'HSR Layout Sector 2', detail: 'Office, market, and residential mix' },
  { name: 'Bellandur Outer Ring Road', detail: 'Office capacity and night parking' },
];

export default function PilotPage() {
  const { t } = useI18n();
  const metricsQ = useQuery({ queryKey: ['challenge-pilot-metrics'], queryFn: async () => {
    const { data, error } = await supabase.rpc('pilot_metrics');
    if (error) throw error;
    return data;
  }, refetchInterval: 30000 });
  const metrics = metricsQ.data;
  const exportPdf = () => {
    const pdf = new jsPDF();
    pdf.setFillColor(10,10,10); pdf.rect(0,0,210,35,'F'); pdf.setTextColor(255,200,0); pdf.setFontSize(22); pdf.text('SpotEarn Bengaluru Pilot',15,22);
    pdf.setTextColor(20,20,20); pdf.setFontSize(12);
    const lines = [
      '30-day parking-sharing pilot plan',
      '',
      `Live approved spots: ${metrics?.total_spots ?? 0}`,
      `Live bookings today: ${metrics?.live_bookings ?? 0}`,
      `Completed bookings: ${metrics?.completed_bookings ?? 0}`,
      `Estimated hours saved: ${metrics?.hours_saved ?? 0}`,
      `Estimated CO2 avoided: ${metrics?.co2_saved_kg ?? 0} kg`,
      `Host earnings paid: Rs ${paiseToRupees(metrics?.earnings_paid_paise)}`,
      '', 'Pilot zones:',
      ...streets.map((street) => `${street.name} — ${street.detail}`),
      '', 'Targets: 500 bookings, 200 hosts, 15,000 hours saved, 12,000 kg CO2 avoided.',
      'Targets are goals, not current results. Impact numbers use estimates described on the live page.',
    ];
    let y = 52; for (const line of lines) { pdf.text(line,15,y); y += 8; if (y > 275) { pdf.addPage(); y = 20; } }
    pdf.save('spotearn-bengaluru-pilot.pdf');
  };

  return (
    <AppShell>
      <section className="relative overflow-hidden rounded-xl border border-border bg-[#E8EFFC] p-6 sm:p-10 lg:p-14">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative max-w-3xl"><Badge variant="warning">30-day civic pilot</Badge><h1 className="mt-5 text-4xl font-extrabold tracking-[-.06em] sm:text-6xl">{t('pilotTitle')}</h1><p className="mt-5 text-lg font-bold">Parking search adds avoidable circling to Bengaluru streets.</p><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">SpotEarn opens empty private and office parking to nearby drivers. Hosts earn from unused capacity; drivers arrive with a confirmed pass instead of searching block by block.</p><div className="mt-7 flex flex-wrap gap-3"><Link to="/search"><Button size="lg">Explore live spots <ArrowRight size={17}/></Button></Link><Button size="lg" variant="outline" onClick={exportPdf}>Export pilot impact PDF</Button></div></div>
      </section>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [MapPin, 'Live approved spots', metrics?.total_spots ?? 0],
          [Clock3, 'Bookings today', metrics?.live_bookings ?? 0],
          [Users, 'Estimated hours saved', metrics?.hours_saved ?? 0],
          [Leaf, 'Estimated CO₂ avoided', `${metrics?.co2_saved_kg ?? 0} kg`],
        ].map(([Icon,label,value]:any)=><Card key={label} className="p-5"><Icon size={18} className="text-primary"/><p className="mt-3 text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-extrabold">{metricsQ.isLoading?<Spinner className="h-5 w-5"/>:Number(value).toLocaleString('en-IN')}</p></Card>)}
      </section>

      <section className="grid gap-8 py-14 lg:grid-cols-[.8fr_1.2fr]">
        <div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">The model</p><h2 className="mt-2 text-3xl font-extrabold tracking-[-.05em]">Make existing parking work better.</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">Drivers waste 20–30 minutes circling while homes, offices, and societies have unused capacity. SpotEarn connects the two with verified listings, timed bookings, gate passes, and in-app payment status.</p><div className="mt-5 space-y-3">{['Supply-first: unlock private and office spaces already built.', 'Time-bound: bookings match real availability windows.', 'Measurable: track completed parking, host earnings, and estimated search time saved.'].map((line)=><p key={line} className="flex gap-2 text-xs"><CheckCircle2 size={15} className="shrink-0 text-success"/>{line}</p>)}</div></div>
        <div><div className="mb-3 flex items-end justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Pilot zones</p><h2 className="mt-1 text-2xl font-extrabold">Start with three corridors</h2></div><Building2 size={21} className="text-primary"/></div><div className="grid gap-3">{streets.map((street,index)=><Card key={street.name} className="flex items-center gap-4 p-4"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary font-extrabold text-primary-foreground">0{index+1}</div><div><h3 className="font-bold">{street.name}</h3><p className="mt-1 text-xs text-muted-foreground">{street.detail}</p></div><Badge variant="outline" className="ml-auto">Proposed zone</Badge></Card>)}</div><p className="mt-3 text-[10px] text-muted-foreground">Partner plan: two residential societies and one office campus. Partnership is a target until confirmed.</p></div>
      </section>

      <section className="rounded-xl border border-border bg-secondary/60 p-5 sm:p-7"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Success metrics</p><h2 className="mt-1 text-2xl font-extrabold">Pilot targets, separate from live results</h2></div><Badge variant="warning">Targets</Badge></div><div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{[['Bookings',t('bookingsTarget')],['Hosts',t('hostsTarget')],['Time saved',t('hoursTarget')],['CO₂ avoided',t('co2Target')]].map(([label,value])=><Card key={label} className="p-4"><p className="text-[10px] text-muted-foreground">{label}</p><p className="mt-1 text-lg font-extrabold text-primary">{value}</p></Card>)}</div><p className="mt-4 text-[10px] leading-5 text-muted-foreground">Live impact is estimated using 20 minutes saved per completed booking and 0.8 kg CO₂ per saved hour. The actual pilot baseline must be agreed with partners before public claims.</p></section>
    </AppShell>
  );
}
