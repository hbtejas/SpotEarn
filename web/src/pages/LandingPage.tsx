import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, BadgeCheck, Building2, CircleParking, Clock3, Leaf, MapPin, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/app-shell';
import { Logo } from '@/components/brand';
import { EarningsCalculator } from '@/components/earnings-calculator';
import { SpotCard } from '@/components/spot-card';
import { QueryError } from '@/components/query-error';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { useInventory } from '@/lib/inventory';
import { logSupabaseError } from '@/lib/supabase-errors';

const ParkingMap = lazy(() => import('@/components/parking-map').then((module) => ({ default: module.ParkingMap })));

export default function LandingPage() {
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const inventory = useInventory(null);
  const [showAllSpots, setShowAllSpots] = useState(false);
  const pilotQ = useQuery({ queryKey: ['pilot-metrics'], staleTime: 60_000, queryFn: async () => {
    const { data, error } = await supabase.rpc('pilot_metrics');
    if (error) throw error;
    return data;
  } });
  const spots = inventory.data || [];
  const visibleSpots = showAllSpots ? spots.slice(0, 6) : spots.slice(0, 3);
  const metrics = pilotQ.data;
  const realtimeReady = inventory.realtimeStatus === 'subscribed';

  return (
    <AppShell>
      <section className="relative overflow-hidden rounded-[24px] bg-[#191919] text-white">
        <div className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-primary/25 blur-3xl" />
        <div className="relative grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.08fr_.92fr] lg:p-14">
          <div className="flex flex-col justify-center">
            <Badge variant="warning"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-success" />{t('heroEyebrow')}</Badge>
            <h1 className="mt-6 max-w-[12ch] text-balance text-4xl font-extrabold leading-[1.02] tracking-[-.055em] sm:text-6xl">{t('heroTitle')}</h1>
            <p className="mt-5 max-w-lg text-sm leading-7 text-white/65 sm:text-base">{t('heroSub')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/search"><Button size="lg">{t('findParking')}<ArrowRight size={17} /></Button></Link>
              <Link to="/host"><Button size="lg" variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10">{t('listSpot')}</Button></Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-semibold text-white/60">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} className="text-[#FFC700]" />{t('escrowTrust')}</span>
              <span className="inline-flex items-center gap-1.5"><BadgeCheck size={14} className="text-[#FFC700]" />{t('verifiedHosts')}</span>
              <span className="inline-flex items-center gap-1.5"><MapPin size={14} className="text-[#FFC700]" />{t('bengaluruFirst')}</span>
            </div>
          </div>
          <div className="relative min-h-[340px] overflow-hidden rounded-[20px] border border-white/10 bg-[#222222] p-5 sm:min-h-[420px]">
            <div className="flex items-center justify-between"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-white/50">Availability</p><span className="inline-flex items-center gap-1.5 rounded-pill bg-white/10 px-2.5 py-1 text-[10px] font-bold"><span className={`h-1.5 w-1.5 rounded-full ${realtimeReady ? 'bg-success' : 'bg-[#FFC700]'}`} />{realtimeReady ? t('liveConnected') : inventory.isLoading ? t('liveConnecting') : t('liveDisconnected')}</span></div>
            <motion.div className="absolute left-1/2 top-[46%] w-[240px] -translate-x-1/2 -translate-y-1/2 [perspective:800px] sm:w-[280px]" animate={reduceMotion ? undefined : { y: [0, -8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} aria-label="Parking space illustration">
              <div className="relative h-52 [transform:rotateX(55deg)_rotateZ(-10deg)]">
                <div className="absolute inset-0 rounded-[26px] border-2 border-dashed border-[#FFC700]/70 bg-[#2C2C2C] shadow-2xl" />
                <div className="absolute left-1/2 top-1/2 h-24 w-40 -translate-x-1/2 -translate-y-1/2 rounded-[24px] bg-primary shadow-[0_18px_40px_rgba(0,0,0,.45)]"><div className="absolute left-5 right-5 top-4 h-6 rounded-[50%] bg-white/25" /><div className="absolute bottom-3 left-7 right-7 h-8 rounded-[50%] bg-black/20" /></div>
                <CircleParking className="absolute -bottom-3 left-5 h-9 w-9 rounded-full bg-[#FFC700] p-1.5 text-[#191919]" />
              </div>
            </motion.div>
            <div className="absolute inset-x-5 bottom-5 rounded-xl border border-white/10 bg-[#151515]/95 p-4 backdrop-blur">
              <div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.12em] text-white/45">{t('liveInCity')}</p><p className="mt-1 text-lg font-extrabold">{inventory.isLoading ? t('loading') : `${spots.length} ${t('spotsListed')}`}</p></div><Link to="/search" className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-[#FFC700]">Explore<ArrowRight size={14} /></Link></div>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Bengaluru pilot impact">
        {[
          { icon: CircleParking, value: metrics?.total_spots, label: 'spots listed' },
          { icon: Clock3, value: metrics?.hours_saved, label: 'hours saved' },
          { icon: Leaf, value: metrics?.co2_saved_kg, label: 'kg CO2 avoided' },
          { icon: Sparkles, value: metrics?.earnings_paid_paise ? Math.round(metrics.earnings_paid_paise / 100) : null, label: 'paid to hosts (Rs)' },
        ].map((item) => { const Icon = item.icon; return <Card key={item.label} className="p-4 sm:p-5"><Icon size={17} className="text-primary" /><p className="mt-3 text-2xl font-extrabold tracking-[-.05em]">{item.value == null ? '--' : Number(item.value).toLocaleString('en-IN')}</p><p className="mt-1 text-[10px] text-muted-foreground">{item.label}</p></Card>; })}
      </section>
      {pilotQ.error && <p className="mt-2 text-xs text-muted-foreground">Pilot impact metrics are temporarily unavailable.</p>}

      <section id="how-it-works" className="scroll-mt-24 py-14 sm:py-20">
        <div className="max-w-xl"><p className="text-xs font-bold uppercase tracking-[.16em] text-primary">{t('simpleBothSides')}</p><h2 className="mt-3 text-3xl font-extrabold tracking-[-.05em] sm:text-4xl">{t('parkingWorksHarder')}</h2><p className="mt-3 text-sm text-muted-foreground">{t('noSearchLoops')}</p></div>
        <div className="mt-7 grid gap-4 md:grid-cols-3">
          {[{ n: '01', title: t('step1Title'), body: t('step1Body'), icon: CircleParking }, { n: '02', title: t('step2Title'), body: t('step2Body'), icon: MapPin }, { n: '03', title: t('step3Title'), body: t('step3Body'), icon: Wallet }].map((step) => { const Icon = step.icon; return <motion.div key={step.n} whileHover={reduceMotion ? undefined : { y: -4 }}><Card className="h-full p-5 sm:p-6"><div className="flex items-center justify-between"><span className="font-extrabold text-primary">{step.n}</span><Icon size={20} className="text-muted-foreground" /></div><h3 className="mt-8 text-lg font-bold">{step.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{step.body}</p></Card></motion.div>; })}
        </div>
      </section>

      <section className="rounded-[20px] border border-border bg-[#E8EFFC] p-5 sm:p-8 lg:p-10">
        <div className="grid items-center gap-7 lg:grid-cols-[.8fr_1.2fr]"><div><Badge variant="warning">{t('hostCalculator')}</Badge><h2 className="mt-4 text-3xl font-extrabold tracking-[-.05em]">{t('turnHoursIntoEarnings')}</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{t('calculatorDescription')}</p><Link to="/host" className="mt-5 inline-block"><Button variant="outline">{t('listSpot')}<ArrowRight size={16} /></Button></Link></div><EarningsCalculator /></div>
      </section>

      <section className="py-14 sm:py-20">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-primary">{t('bengaluruNow')}</p><h2 className="mt-2 text-3xl font-extrabold tracking-[-.05em]">{t('liveParkingMap')}</h2><p className="mt-2 text-xs text-muted-foreground" aria-live="polite">{realtimeReady ? t('liveConnected') : t('liveDisconnected')}</p></div><Link to="/search" className="text-xs font-bold text-primary">{t('exploreAll')}<ArrowRight className="ml-1 inline" size={14} /></Link></div>
        {inventory.error || inventory.configError ? <QueryError error={inventory.error} configError={inventory.configError} onRetry={() => void inventory.refetch()} retrying={inventory.isFetching} /> : (
          <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
            {spots.length ? <Suspense fallback={<Skeleton className="h-[420px] rounded-xl" />}><ParkingMap spots={spots.slice(0, 20)} center={[12.9352, 77.6245]} height="420px" /></Suspense> : <Skeleton className="h-[420px] rounded-xl" />}
            <div className="grid gap-3">
              {inventory.isLoading && [0, 1, 2].map((n) => <Skeleton key={n} className="h-40 rounded-xl" />)}
              {visibleSpots.map((spot) => <SpotCard key={spot.id} spot={spot} />)}
              {!inventory.isLoading && spots.length === 0 && <Card className="flex flex-col justify-center p-6"><h3 className="text-lg font-bold">{t('noLiveSpots')}</h3><p className="mt-2 text-sm text-muted-foreground">{t('firstHost')}</p><Link to="/host" className="mt-4"><Button>{t('listFirstSpot')}</Button></Link></Card>}
              {spots.length > 3 && <Button variant="ghost" onClick={() => setShowAllSpots((value) => !value)}>{showAllSpots ? 'Show fewer spots' : 'Show more spots'}</Button>}
            </div>
          </div>
        )}
      </section>

      <section className="relative overflow-hidden rounded-[20px] bg-primary p-6 text-white sm:p-10">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-black/10 blur-3xl" />
        <div className="relative grid items-center gap-6 md:grid-cols-[1fr_auto]"><div><p className="text-xs font-extrabold uppercase tracking-[.15em] text-white/70">{t('officesCommunities')}</p><h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-[-.05em] sm:text-4xl">{t('emptySpaces')}</h2><p className="mt-3 max-w-xl text-sm text-white/75">{t('officeDescription')}</p></div><Link to="/host/bulk"><Button className="bg-white text-primary hover:bg-white/90">{t('openBulkMode')}<ArrowRight size={16} /></Button></Link></div>
      </section>

      <section className="grid gap-4 py-14 sm:grid-cols-3 sm:py-20">
        {[{ icon: ShieldCheck, title: t('paymentHeldSafely'), body: t('paymentEscrowDescription') }, { icon: BadgeCheck, title: t('verifiedHosts'), body: t('verifiedHostsDescription') }, { icon: Leaf, title: t('lessCircling'), body: t('lessCirclingDescription') }].map((item) => { const Icon = item.icon; return <Card key={item.title} className="p-5"><Icon size={20} className="text-primary" /><h3 className="mt-4 font-bold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p></Card>; })}
      </section>

      <section className="mb-12 flex flex-col justify-between gap-5 rounded-[20px] border border-border bg-card p-6 sm:flex-row sm:items-center sm:p-8"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">{t('careersEyebrow')}</p><h2 className="mt-2 text-2xl font-extrabold tracking-[-.04em]">Build the next chapter of urban mobility.</h2><p className="mt-2 text-sm text-muted-foreground">Our first opening: Software Development Engineer Intern.</p></div><Link to="/careers"><Button variant="outline">{t('careers')}<ArrowRight size={15} /></Button></Link></section>

      <footer className="border-t border-border py-8 text-xs text-muted-foreground"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><Logo /><p className="mt-2 max-w-sm">{t('footerDescription')}</p></div><div className="flex flex-wrap gap-x-5 gap-y-2"><Link to="/pilot" className="hover:text-primary">Bengaluru pilot</Link><Link to="/careers" className="hover:text-primary">Careers</Link><Link to="/legal/privacy" className="hover:text-primary">Privacy</Link><Link to="/legal/terms" className="hover:text-primary">Terms</Link><Link to="/gov" className="hover:text-primary">{t('cityImpact')}</Link></div></div></footer>
    </AppShell>
  );
}
