import { useRef, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useInView } from 'framer-motion';
import { ArrowRight, BadgeCheck, Building2, CalendarDays, Car, Clock, MapPin, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { INR, money } from '../lib/format';
import { CountUp, EmptyWindowClock, PageTransition } from '../components/common';
import ParkingDiorama3D from '../components/diorama';
import { SpotMap } from '../components/maps';
import { Button, Card, Range } from '../components/ui';
import { Brand } from '../components/home/Brand';
import { Reveal } from '../components/home/Reveal';
import { SearchSurface, type SearchIntent } from '../components/home/SearchSurface';
import { ProofStrip } from '../components/home/ProofStrip';

const BLR = { lat: 12.9352, lng: 77.6245 };
const TICKER = [
  'Your parking should pay for itself.',
  'Listed by verified hosts.',
  'Booked by verified drivers.',
  'Payment held until checkout.',
  'QR or OTP entry at the gate.',
];

function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function LandingPage() {
  const { t } = useI18n();
  const token = useAuth((s) => s.token);
  const navigate = useNavigate();
  const [price, setPrice] = useState(150);
  const [days, setDays] = useState(20);
  const [intent, setIntent] = useState<SearchIntent>({
    city: 'Bengaluru',
    area: '',
    vehicleType: 'sedan',
    date: tomorrow(),
    time: '10:00',
    hours: '4',
  });
  const [error, setError] = useState('');
  const calc = money(price * days);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['landing-spots'],
    queryFn: async () => (await api.get('/spots/nearby', { params: { lat: BLR.lat, lng: BLR.lng, radius: 25, city: 'Bengaluru', availableNow: 'true' } })).data,
    retry: 1,
  });
  const spots = data?.spots ?? [];
  const featureSpot = spots[0];
  const marqueeRef = useRef<HTMLDivElement>(null);
  const marqueeInView = useInView(marqueeRef, { amount: 0.1 });
  const liveMapRef = useRef<HTMLElement>(null);
  const liveMapInView = useInView(liveMapRef, { amount: 0.1 });

  const ratedSpots = useMemo(() => spots.filter((spot: any) => Number(spot.rating) > 0), [spots]);
  const rating = useMemo(() => {
    if (!ratedSpots.length) return null;
    return ratedSpots.reduce((sum: number, spot: any) => sum + Number(spot.rating), 0) / ratedSpots.length;
  }, [ratedSpots]);

  const scrollToSection = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!intent.area.trim()) {
      setError('Add a locality or landmark so we can rank spots nearby.');
      return;
    }
    setError('');
    const params = new URLSearchParams({
      city: intent.city,
      q: intent.area.trim(),
      vehicleType: intent.vehicleType,
      date: intent.date,
      time: intent.time,
      hours: intent.hours,
    });
    const targetUrl = `/app/search?${params.toString()}`;
    if (token) navigate(targetUrl);
    else navigate('/auth', { state: { from: targetUrl, role: 'driver' } });
  };
  const pathCards = [
    {
      label: 'For drivers',
      title: 'Park in minutes',
      icon: MapPin,
      steps: [
        ['01', 'Search your area', 'Pick a locality, time and vehicle.'],
        ['02', 'Book and pay', 'The price, fee and GST are shown up front.'],
        ['03', 'Enter with ease', 'Use a QR pass or the four-digit gate OTP.'],
      ],
      cta: 'Find parking',
      to: token ? '/app/search' : '/auth',
      state: { role: 'driver' },
    },
    {
      label: 'For hosts',
      title: 'Earn from empty hours',
      icon: Sparkles,
      steps: [
        ['01', 'List your spot', 'Add your slot, price and the hours you are away.'],
        ['02', 'Go live instantly', 'Nearby drivers see it once the listing is approved.'],
        ['03', 'Get paid after checkout', 'Your base price stays yours; the fee is on top.'],
      ],
      cta: 'List your spot',
      to: token ? '/app/list' : '/auth',
      state: { role: 'host' },
    },
  ];

  const trustItems = [
    { icon: ShieldCheck, title: 'Money held until checkout', body: 'Drivers pay into escrow. Hosts are paid only after the booking is checked out.' },
    { icon: Clock, title: 'Entry that works offline', body: 'Show a QR pass or share a four-digit gate OTP. Guards can verify even without internet at the gate.' },
    { icon: Car, title: 'One slot, one booking', body: 'When a spot is booked or a host pauses it, it leaves the map for everyone right away.' },
  ];

  return (
    <PageTransition>
      <div className="min-h-screen bg-canvas">
        <div className="cred-invert border-b border-black">
          <div className="mx-auto flex h-11 max-w-[1280px] items-center justify-between gap-4 px-5 md:px-10">
            <p className="truncate font-display text-[10px] font-bold tracking-[0.08em] text-on-dark">
              Now live in Bengaluru and Mumbai · verified hosts · OTP gate entry
            </p>
            <Link to="/guard" className="hidden h-11 shrink-0 items-center font-display text-[10px] font-bold text-on-dark underline decoration-accent decoration-2 underline-offset-4 sm:inline-flex">
              Guard console
            </Link>
          </div>
        </div>

        <header className="sticky top-0 z-40 border-b border-line bg-canvas">
          <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-3 px-5 md:px-10">
            <Brand />
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Landing navigation">
              <a href="#how-it-works" onClick={(event) => scrollToSection(event, 'how-it-works')} className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-display text-[13px] font-bold text-ink-2 hover:text-black">How it works</a>
              <a href="#calculator" onClick={(event) => scrollToSection(event, 'calculator')} className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-display text-[13px] font-bold text-ink-2 hover:text-black">Earnings</a>
              <a href="#live-map" onClick={(event) => scrollToSection(event, 'live-map')} className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-display text-[13px] font-bold text-ink-2 hover:text-black">Explore</a>
            </nav>
            <div className="flex items-center gap-2">
              {token ? (
                <Link to="/app/search"><Button size="sm">Open app</Button></Link>
              ) : (
                <>
                  <Link to="/auth" className="hidden sm:block"><Button variant="ghost" size="sm">{t('login')}</Button></Link>
                  <Link to="/auth" state={{ role: 'host' }}><Button variant="secondary" size="sm">{t('listMySpot')}</Button></Link>
                </>
              )}
            </div>
          </div>
        </header>

        <main id="main-content">
          <section className="relative mx-auto max-w-[1280px] overflow-hidden px-5 pb-10 pt-3 md:px-10 md:pb-20 md:pt-8">
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.03fr_0.97fr] lg:gap-12">
              <Reveal className="min-w-0" y={10}>
                <p className="eyebrow hidden items-center gap-2 text-accent sm:flex">
                  <span className="h-1.5 w-1.5 rounded-2xl bg-accent" /> Parking, repriced · Bengaluru &amp; Mumbai
                </p>
                <h1 className="display-hero mt-3 text-[32px] md:text-[70px]">
                  Parking that pays
                  <span className="mt-1 block w-fit max-w-full bg-accent px-2 font-editorial font-normal text-black md:mt-2">for itself.</span>
                </h1>
                <p className="mt-4 max-w-xl text-[15px] leading-6 text-ink-2 md:text-[17px] md:leading-7">
                  Find verified parking in seconds, or turn the empty spot you leave behind into monthly income.
                </p>

                <SearchSurface
                  intent={intent}
                  onChange={setIntent}
                  onSubmit={submitSearch}
                  error={error}
                  minDate={tomorrow()}
                />

                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-ink-2">
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-accent" aria-hidden="true" /> {t('phoneVerified')}</span>
                  <span className="inline-flex items-center gap-1.5"><BadgeCheck size={13} className="text-accent" aria-hidden="true" /> Escrow protected</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Star size={13} className="fill-accent text-accent" aria-hidden="true" />
                    {rating != null ? `${rating.toFixed(1)} average host rating` : 'Rated after every checkout'}
                  </span>
                </div>

                <Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="mt-4 flex min-h-[44px] items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 transition-colors hover:border-black">
                  <div>
                    <p className="font-display text-[13px] font-bold">Have a spare spot?</p>
                    <p className="mt-1 text-[11px] text-ink-2">List it in one tap and earn up to ₹3,000 a month.</p>
                  </div>
                  <ArrowRight size={17} className="shrink-0 text-accent" aria-hidden="true" />
                </Link>
              </Reveal>

              <Reveal className="min-w-0" delay={0.08} y={0}>
                <div className="mb-3 flex items-end justify-between gap-3">
                  <p className="eyebrow text-accent">Live inventory</p>
                  <p className="text-[10px] font-bold text-ink-2">Pins update as drivers book</p>
                </div>
                <ParkingDiorama3D
                  liveCount={spots.length}
                  featuredTitle={featureSpot?.title || 'Live spots appear here'}
                  featuredHref={featureSpot ? `/app/spot/${featureSpot._id}` : '/app/search'}
                  locality={featureSpot?.locality || 'Bengaluru'}
                  price={featureSpot?.pricePerHour ?? 0}
                  rating={Number(featureSpot?.rating || rating || 0)}
                />
              </Reveal>
            </div>
          </section>
          <ProofStrip loading={isLoading} count={spots.length} rating={rating} ratedCount={ratedSpots.length} />

          <section ref={marqueeRef} data-testid="landing-marquee" className={`overflow-hidden border-b border-black bg-black py-3.5 ${marqueeInView ? '' : 'pause-animations'}`}>
            <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
              {[0, 1].map((group) => (
                <div key={group} className="flex gap-10" aria-hidden={group === 1 ? true : undefined}>
                  {TICKER.map((item) => (
                    <span key={item} className="inline-flex items-center gap-3 font-display text-[11px] font-bold text-on-dark">
                      <span className="h-1 w-1 rounded-2xl bg-accent" /> {item}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section id="how-it-works" className="scroll-mt-24 border-b border-line bg-surface">
            <div className="mx-auto max-w-[1280px] px-5 py-12 md:px-10 md:py-[112px]">
              <div className="grid gap-6 md:grid-cols-[0.9fr_1.1fr] md:items-end">
                <div className="max-w-2xl">
                  <p className="eyebrow text-accent">How it works</p>
                  <h2 className="section-title mt-3">
                    Two sides. <span className="font-editorial font-normal">One live listing.</span>
                  </h2>
                </div>
                <p className="max-w-xl text-[15px] leading-6 text-ink-2 md:text-[17px] md:leading-7">
                  Drivers look for a place to park. Hosts put empty space to work. Both meet at the same live listing, with the rules shown before anyone pays.
                </p>
              </div>

              <div className="mt-10 grid gap-4 md:mt-14 md:grid-cols-2 md:gap-6">
                {pathCards.map((path, index) => (
                  <Reveal key={path.label} className="h-full" delay={index * 0.08}>
                    <div className="flex h-full flex-col rounded-card border border-line bg-canvas p-6 md:p-8">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="eyebrow text-accent">{path.label}</p>
                          <div className="mt-2 flex items-center gap-2">
                            <path.icon size={18} className="shrink-0 text-accent" aria-hidden="true" />
                            <h3 className="font-display text-xl font-bold tracking-[-0.02em] md:text-2xl">{path.title}</h3>
                          </div>
                        </div>
                        <span className="font-editorial text-4xl leading-none text-accent/40 md:text-5xl" aria-hidden="true">0{index + 1}</span>
                      </div>

                      <ol className="mt-6 divide-y divide-line border-y border-line">
                        {path.steps.map(([number, stepTitle, stepBody]) => (
                          <li key={number} className="flex gap-3 py-3">
                            <span className="font-display text-[11px] font-bold text-ink-2">{number}</span>
                            <span className="min-w-0">
                              <span className="block font-display text-[13px] font-bold">{stepTitle}</span>
                              <span className="mt-0.5 block text-[12px] leading-5 text-ink-2">{stepBody}</span>
                            </span>
                          </li>
                        ))}
                      </ol>

                      <Link to={path.to} state={path.state} className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 pt-6 font-display text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">
                        {path.cta} <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>

          <section id="calculator" className="mx-auto max-w-[1280px] scroll-mt-24 px-5 py-12 md:px-10 md:py-[112px]">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
              <div className="min-w-0">
                <p className="eyebrow text-accent">Host earnings</p>
                <h2 className="section-title mt-3">
                  A few empty hours. <span className="font-editorial font-normal">A meaningful second income.</span>
                </h2>
                <p className="mt-4 max-w-lg text-[15px] leading-6 text-ink-2 md:text-[17px] md:leading-7">
                  Move the sliders. The math stays honest: drivers pay the base price plus platform fee and GST on the fee; hosts keep the base.
                </p>
                <div className="mt-6 grid max-w-md grid-cols-2 gap-3">
                  <div className="rounded-card border border-line bg-surface p-4"><p className="text-[11px] text-ink-2">Per day</p><p className="mt-2 font-display text-2xl font-bold">{INR(price)}</p></div>
                  <div className="rounded-card border border-line bg-surface p-4"><p className="text-[11px] text-ink-2">Weekdays</p><p className="mt-2 font-display text-2xl font-bold">{days}</p></div>
                </div>
                <Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 font-display text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">
                  List your spot <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <div className="mt-8 max-w-md"><EmptyWindowClock /></div>
              </div>

              <Card className="min-w-0 p-6 md:p-8">
                <div className="space-y-6">
                  <div>
                    <div className="flex items-end justify-between gap-4"><label className="label mb-0" htmlFor="calc-price">Price per day</label><span className="font-display text-xl font-bold">{INR(price)}</span></div>
                    <Range min={50} max={300} step={10} value={price} onChange={setPrice} label="Price per day" />
                    <div className="flex justify-between text-[10px] text-ink-2"><span>₹50</span><span>₹300</span></div>
                  </div>
                  <div>
                    <div className="flex items-end justify-between gap-4"><label className="label mb-0" htmlFor="calc-days">Days per month</label><span className="font-display text-xl font-bold">{days} days</span></div>
                    <Range min={1} max={30} value={days} onChange={setDays} label="Days per month" />
                    <div className="flex justify-between text-[10px] text-ink-2"><span>1</span><span>30</span></div>
                  </div>
                  <div className="rounded-card bg-tint p-5">
                    <p className="eyebrow text-ink-2">You earn / month</p>
                    <CountUp value={Math.round(calc.hostEarning)} className="display-stat mt-2 block text-black" />
                    <div className="mt-5 grid gap-2 border-t border-accent/30 pt-4 text-[11px] text-ink-2 sm:grid-cols-3">
                      <span>Gross {INR(calc.base)}</span>
                      <span>Fee {INR(calc.commission)}</span>
                      <span>GST on fee {INR(calc.gst, { decimals: true })}</span>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </section>
          <section ref={liveMapRef} id="live-map" className={`scroll-mt-24 border-y border-line bg-surface ${liveMapInView ? '' : 'pause-animations'}`}>
            <div className="mx-auto max-w-[1280px] px-5 py-12 md:px-10 md:py-[112px]">
              <div className="grid gap-8 lg:grid-cols-[1fr_1.35fr] lg:items-stretch">
                <div className="min-w-0">
                  <p className="eyebrow flex items-center gap-2 text-accent"><span className="h-1.5 w-1.5 animate-pulse rounded-2xl bg-accent" /> Live in Bengaluru</p>
                  <h2 className="section-title mt-3">Real spots, available right now.</h2>
                  <p className="mt-4 max-w-md text-[15px] leading-6 text-ink-2 md:text-[17px] md:leading-7">
                    {isError
                      ? 'Live inventory is temporarily unavailable. The map still shows the city — try a search to refresh availability.'
                      : isLoading
                        ? 'Checking live availability around Bengaluru.'
                        : spots.length
                          ? `${spots.length} verified ${spots.length === 1 ? 'spot is' : 'spots are'} live near you. When one is booked, it leaves the map for everyone.`
                          : 'No spots are live right now. New listings appear on the map as hosts publish them.'}
                  </p>

                  {featureSpot ? (
                    <Link
                      to={`/app/spot/${featureSpot._id}`}
                      aria-label={`View featured spot ${featureSpot.title}`}
                      className="group mt-6 block rounded-card border border-line bg-surface p-4 transition-colors hover:border-black"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="eyebrow text-accent">Featured live spot</p>
                        <span className={`chip py-0.5 ${featureSpot.availableNow === false ? '' : 'border-accent bg-tint text-black'}`}>
                          {featureSpot.availableNow === false ? 'Busy now' : 'Available now'}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-1 font-display text-lg font-bold tracking-[-0.02em]">{featureSpot.title}</h3>
                      <p className="mt-1 text-[13px] text-ink-2">
                        {featureSpot.locality || featureSpot.city}
                        {featureSpot.distanceKm != null && ` · ${featureSpot.distanceKm.toFixed(1)} km away`}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-ink-2">
                        <span className="inline-flex items-center gap-1">
                          <Star size={13} className="fill-accent text-accent" aria-hidden="true" />
                          {Number(featureSpot.rating) > 0 ? `${Number(featureSpot.rating).toFixed(1)} rating` : 'New listing'}
                        </span>
                        <span className="inline-flex items-center gap-1"><BadgeCheck size={13} className="text-accent" aria-hidden="true" /> {featureSpot.host?.name || 'Verified host'}</span>
                        <span className="font-display text-[15px] font-bold text-black">{INR(featureSpot.pricePerHour)} <span className="font-body text-[10px] font-normal text-ink-2">per hour</span></span>
                      </div>
                      {(featureSpot.amenities?.covered || featureSpot.amenities?.cctv || featureSpot.amenities?.evCharging) && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {featureSpot.amenities?.covered && <span className="chip py-0.5">Covered</span>}
                          {featureSpot.amenities?.cctv && <span className="chip py-0.5">CCTV</span>}
                          {featureSpot.amenities?.evCharging && <span className="chip py-0.5">EV ready</span>}
                        </div>
                      )}
                      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px]">
                        <span className="text-ink-2">QR or OTP entry</span>
                        <span className="inline-flex items-center gap-1 font-display font-bold">View listing <ArrowRight size={12} aria-hidden="true" /></span>
                      </div>
                    </Link>
                  ) : (
                    <div className="mt-6 rounded-card border border-dashed border-line bg-canvas p-5">
                      <p className="font-display text-sm font-bold">No live listings right now</p>
                      <p className="mt-1 text-[12px] leading-5 text-ink-2">New spots appear here as hosts publish them. List yours and be first in your locality.</p>
                    </div>
                  )}

                  <Link to="/app/search" className="mt-6 block sm:inline-block">
                    <Button className="w-full sm:w-auto">Explore all spots <ArrowRight size={17} aria-hidden="true" /></Button>
                  </Link>
                </div>

                <div className="min-w-0">
                  <div className="flex h-full flex-col overflow-hidden rounded-card border border-black bg-canvas">
                    <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
                      <p className="eyebrow">Live map · Bengaluru</p>
                      <p className="text-[10px] font-bold text-ink-2">{isLoading ? 'Loading pins' : `${spots.length} ${spots.length === 1 ? 'pin' : 'pins'}`}</p>
                    </div>
                    <div className="p-2">
                      <SpotMap spots={spots.slice(0, 18)} center={BLR} height="420px" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="cred-invert border-t border-black">
            <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-12 md:px-10 md:py-[112px] lg:grid-cols-[1.12fr_0.88fr] lg:items-center">
              <div className="min-w-0">
                <p className="eyebrow flex items-center gap-2 text-accent"><span className="h-1.5 w-1.5 rounded-2xl bg-accent" /> For hosts and buildings</p>
                <h2 className="mt-4 max-w-2xl font-display text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-on-dark md:text-[64px]">
                  Buildings sleep.
                  <span className="block font-editorial font-normal">Parking needn't.</span>
                </h2>
                <p className="mt-5 max-w-xl text-[16px] leading-7 text-on-dark/70 md:text-[17px]">
                  List a single spot or a whole building. Set your hours and your price, keep the base fare, and get paid after every checkout.
                </p>
                <div className="mt-7 flex flex-wrap gap-2">
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">Individual spots</span>
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">Bulk building listings</span>
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">Night mode</span>
                </div>
              </div>

              <div className="rounded-card border border-on-dark/20 bg-[#0c0c0c] p-6 md:p-8">
                <div className="flex items-center justify-between gap-3">
                  <p className="eyebrow text-accent">Bulk mode</p>
                  <Building2 size={20} className="text-accent" aria-hidden="true" />
                </div>
                <p className="mt-5 font-display text-3xl font-bold tracking-[-0.03em] text-on-dark">Built for buildings with 100+ spots.</p>
                <ul className="mt-5 space-y-3 text-[13px] text-on-dark/75">
                  <li className="flex items-center gap-2"><BadgeCheck size={14} className="shrink-0 text-accent" aria-hidden="true" /> Auto-list in the evening, pause in the morning</li>
                  <li className="flex items-center gap-2"><CalendarDays size={14} className="shrink-0 text-accent" aria-hidden="true" /> Resident monthly passes</li>
                  <li className="flex items-center gap-2"><ShieldCheck size={14} className="shrink-0 text-accent" aria-hidden="true" /> Guard QR and OTP checks</li>
                </ul>
                <Link to={token ? '/app/host/bulk' : '/auth'} state={{ role: 'host' }} className="btn btn-primary mt-6 w-full">List a building <ArrowRight size={16} aria-hidden="true" /></Link>
                <p className="mt-3 text-center text-[10px] text-on-dark/50">No listing fee. You keep the base fare.</p>
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-[1280px] px-5 py-12 md:px-10 md:py-[112px]">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="eyebrow text-accent">Trust built in</p>
                <h2 className="section-title mt-3">Safe at every step.</h2>
                <p className="mt-4 text-[15px] leading-6 text-ink-2 md:text-[17px] md:leading-7">From payment to the gate, every booking runs on rules you can see.</p>
              </div>
              {rating != null && (
                <p className="flex items-center gap-2 font-display text-[13px] font-bold">
                  <Star size={16} className="fill-accent text-accent" aria-hidden="true" />
                  {rating.toFixed(1)} average spot rating
                </p>
              )}
            </div>

            <div className="mt-10 grid gap-px overflow-hidden rounded-card border border-line bg-line md:grid-cols-3">
              {trustItems.map((item, index) => (
                <div key={item.title} className="bg-surface p-6 md:p-8">
                  <div className="flex items-center justify-between">
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-tint text-accent"><item.icon size={20} aria-hidden="true" /></span>
                    <span className="font-editorial text-3xl leading-none text-ink-3" aria-hidden="true">0{index + 1}</span>
                  </div>
                  <h3 className="mt-6 font-display text-lg font-bold">{item.title}</h3>
                  <p className="mt-2 text-[15px] leading-6 text-ink-2">{item.body}</p>
                </div>
              ))}
            </div>
          </section>
        </main>

        <footer className="border-t border-black bg-surface">
          <div className="mx-auto max-w-[1280px] px-5 py-12 md:px-10 md:py-16">
            <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-[1.5fr_1fr_1fr_1fr] md:gap-10">
              <div>
                <Brand />
                <p className="mt-2 max-w-xs text-[13px] leading-5 text-ink-2">Your empty parking should earn for you. Built for Bengaluru and Mumbai.</p>
                <p className="mt-5 font-editorial text-2xl leading-tight text-black">Parking that pays for itself.</p>
              </div>
              <div>
                <p className="label">Explore</p>
                <ul className="mt-1 text-[12px] font-bold">
                  <li><Link to="/app/search" className="inline-flex min-h-[44px] items-center hover:underline">Find parking</Link></li>
                  <li><a href="#how-it-works" onClick={(event) => scrollToSection(event, 'how-it-works')} className="inline-flex min-h-[44px] items-center hover:underline">How it works</a></li>
                  <li><a href="#live-map" onClick={(event) => scrollToSection(event, 'live-map')} className="inline-flex min-h-[44px] items-center hover:underline">Live map</a></li>
                </ul>
              </div>
              <div>
                <p className="label">For hosts</p>
                <ul className="mt-1 text-[12px] font-bold">
                  <li><Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="inline-flex min-h-[44px] items-center hover:underline">List your spot</Link></li>
                  <li><a href="#calculator" onClick={(event) => scrollToSection(event, 'calculator')} className="inline-flex min-h-[44px] items-center hover:underline">Earnings calculator</a></li>
                  <li><Link to={token ? '/app/host/bulk' : '/auth'} state={{ role: 'host' }} className="inline-flex min-h-[44px] items-center hover:underline">Bulk mode</Link></li>
                </ul>
              </div>
              <div>
                <p className="label">Account</p>
                <ul className="mt-1 text-[12px] font-bold">
                  <li><Link to={token ? '/app/search' : '/auth'} className="inline-flex min-h-[44px] items-center hover:underline">{token ? 'Open app' : t('login')}</Link></li>
                  <li><Link to="/guard" className="inline-flex min-h-[44px] items-center hover:underline">Guard console</Link></li>
                  <li><Link to="/admin" className="inline-flex min-h-[44px] items-center hover:underline">Admin</Link></li>
                </ul>
              </div>
            </div>
            <div className="mt-8 flex flex-col gap-3 border-t border-line pt-6 text-[11px] text-ink-2 sm:flex-row sm:items-center sm:justify-between">
              <span>© {new Date().getFullYear()} SpotEarn</span>
              <span>Bengaluru · Mumbai · Verified hosts, secure payments</span>
            </div>
          </div>
        </footer>
      </div>
    </PageTransition>
  );
}
