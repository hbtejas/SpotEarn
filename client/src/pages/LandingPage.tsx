import { useRef, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, useInView } from 'framer-motion';
import { ArrowRight, BadgeCheck, Building2, CalendarDays, Car, Clock, MapPin, Search, ShieldCheck, Sparkles, Star, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { INR, money } from '../lib/format';
import { ParkingSlot3D, CountUp, EmptyWindowClock, PageTransition } from '../components/common';
import ParkingDiorama3D from '../components/diorama';
import { SpotMap } from '../components/maps';
import { Button, Card, Input, Range, Select } from '../components/ui';
import { Logo } from '../components/layout';

const BLR = { lat: 12.9352, lng: 77.6245 };
const VEHICLES = ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'];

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
  const [intent, setIntent] = useState({ city: 'Bengaluru', area: '', vehicleType: 'sedan', date: tomorrow(), time: '10:00', hours: '4' });
  const [error, setError] = useState('');
  const calc = money(price * days);

  const { data } = useQuery({
    queryKey: ['landing-spots'],
    queryFn: async () => (await api.get('/spots/nearby', { params: { lat: BLR.lat, lng: BLR.lng, radius: 25, city: 'Bengaluru', availableNow: 'true' } })).data,
    retry: 1,
  });
  const spots = data?.spots || [];
  const featureSpot = spots[0];
  const marqueeRef = useRef<HTMLDivElement>(null);
  const marqueeInView = useInView(marqueeRef, { amount: 0.1 });
  const liveMapRef = useRef<HTMLElement>(null);
  const liveMapInView = useInView(liveMapRef, { amount: 0.1 });

  const scrollToSection = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const rating = useMemo(() => {
    if (!spots.length) return 4.8;
    const rated = spots.filter((spot: any) => spot.rating > 0);
    if (!rated.length) return 4.8;
    return rated.reduce((sum: number, spot: any) => sum + spot.rating, 0) / rated.length;
  }, [spots]);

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

  return (
    <PageTransition>
      <div className="min-h-screen bg-canvas">
        <div className="cred-invert border-b border-black">
          <div className="mx-auto flex h-9 max-w-[1280px] items-center justify-between gap-4 px-5 md:px-10">
            <p className="truncate font-display text-[10px] font-bold tracking-[0.08em] text-on-dark">
              Now live in Bengaluru and Mumbai · verified hosts, OTP gate entry
            </p>
            <Link to="/guard" className="hidden shrink-0 font-display text-[10px] font-bold text-on-dark underline decoration-accent decoration-2 underline-offset-4 sm:block">
              Guard console
            </Link>
          </div>
        </div>

        <header className="sticky top-0 z-40 border-b border-line bg-canvas">
          <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-4 px-5 md:px-10">
            <Logo />
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Landing navigation">
              <a href="#how-it-works" onClick={(e) => scrollToSection(e, 'how-it-works')} className="rounded-lg px-3 py-2 font-display text-[13px] font-bold text-ink-2 hover:text-black">How it works</a>
              <a href="#calculator" onClick={(e) => scrollToSection(e, 'calculator')} className="rounded-lg px-3 py-2 font-display text-[13px] font-bold text-ink-2 hover:text-black">Earnings</a>
              <a href="#live-map" onClick={(e) => scrollToSection(e, 'live-map')} className="rounded-lg px-3 py-2 font-display text-[13px] font-bold text-ink-2 hover:text-black">Explore</a>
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
          <section className="mx-auto max-w-[1280px] overflow-hidden px-5 pb-12 pt-4 md:px-10 md:pb-24 md:pt-8">
            <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
              <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="min-w-0">
                <p className="eyebrow hidden items-center gap-2 text-accent sm:flex"><span className="h-1.5 w-1.5 rounded-2xl bg-accent" /> Parking, repriced · Bengaluru &amp; Mumbai</p>
                <h1 className="display-hero mt-3 text-[32px] md:text-[70px]">
                  Your parking sits empty for 10 hours.
                  <span className="mt-2 block w-fit max-w-full bg-accent px-2 font-editorial font-normal text-black">Earn ₹3,000/mo.</span>
                </h1>
                <p className="mt-4 max-w-xl text-[15px] leading-6 text-ink-2">
                  Find verified parking in seconds, or turn your empty spot into monthly income.
                </p>

                <Card id="quick-search" className="mt-3 min-w-0 scroll-mt-28 p-4 shadow-sm">
                  <div className="mb-3 flex min-w-0 items-center justify-between gap-3">
                    <h2 className="min-w-0 font-display text-base font-bold tracking-[-0.02em]">Find parking near you</h2>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tint text-accent"><Search size={17} aria-hidden="true" /></span>
                  </div>
                  <form onSubmit={submitSearch} className="min-w-0 space-y-3">
                    <div className="grid min-w-0 gap-3 sm:grid-cols-[140px_1fr]">
                      <div className="min-w-0">
                        <label className="label" htmlFor="landing-city">City</label>
                        <Select id="landing-city" value={intent.city} onChange={(e) => setIntent({ ...intent, city: e.target.value })}>
                          <option>Bengaluru</option><option>Mumbai</option>
                        </Select>
                      </div>
                      <div className="min-w-0">
                        <label className="label" htmlFor="landing-area">Locality or landmark</label>
                        <div className="relative">
                          <MapPin size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" aria-hidden="true" />
                          <Input id="landing-area" value={intent.area} onChange={(e) => { setIntent({ ...intent, area: e.target.value }); setError(''); }} placeholder="Koramangala, HSR Layout, BKC…" className="pl-10" aria-invalid={!!error} aria-describedby={error ? 'landing-area-error' : undefined} />
                        </div>
                      </div>
                    </div>
                    {error && <p id="landing-area-error" role="alert" className="text-[11px] font-bold">! {error}</p>}
                    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="min-w-0"><label className="label" htmlFor="landing-date">Date</label><Input id="landing-date" type="date" value={intent.date} min={tomorrow()} onChange={(e) => setIntent({ ...intent, date: e.target.value })} /></div>
                      <div className="min-w-0"><label className="label" htmlFor="landing-time">Start time</label><Input id="landing-time" type="time" value={intent.time} onChange={(e) => setIntent({ ...intent, time: e.target.value })} /></div>
                      <div className="min-w-0">
                        <label className="label" htmlFor="landing-hours">Duration</label>
                        <Select id="landing-hours" value={intent.hours} onChange={(e) => setIntent({ ...intent, hours: e.target.value })}>
                          {['1', '2', '4', '8', '10'].map((hour) => <option key={hour} value={hour}>{hour} {hour === '1' ? 'hour' : 'hours'}</option>)}
                        </Select>
                      </div>
                      <div className="min-w-0"><label className="label" htmlFor="landing-vehicle">Vehicle</label><Select id="landing-vehicle" value={intent.vehicleType} onChange={(e) => setIntent({ ...intent, vehicleType: e.target.value })}>{VEHICLES.map((vehicle) => <option key={vehicle} value={vehicle}>{vehicle[0].toUpperCase() + vehicle.slice(1)}</option>)}</Select></div>
                    </div>
                    <Button type="submit" size="lg" className="w-full">Search parking <ArrowRight size={17} aria-hidden="true" /></Button>
                    <p className="sr-only">Planning context is saved for booking. Live availability is shown for today.</p>
                  </form>
                </Card>

                <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-ink-2">
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-accent" aria-hidden="true" /> {t('phoneVerified')}</span>
                  <span className="inline-flex items-center gap-1.5"><BadgeCheck size={13} className="text-accent" aria-hidden="true" /> Escrow protected</span>
                  <span className="inline-flex items-center gap-1.5"><Star size={13} className="fill-accent text-accent" aria-hidden="true" /> {rating.toFixed(1)} average host rating</span>
                </div>

                <Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="mt-5 flex items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 transition-colors hover:border-black">
                  <div>
                    <p className="font-display text-[13px] font-bold">Have a spare spot?</p>
                    <p className="mt-1 text-[11px] text-ink-2">List it in one tap and earn up to ₹3,000 a month.</p>
                  </div>
                  <ArrowRight size={17} className="shrink-0 text-accent" aria-hidden="true" />
                </Link>
              </motion.div>

              <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, delay: 0.12 }} className="relative min-w-0">
                <ParkingDiorama3D
                  liveCount={spots.length || 12}
                  featuredTitle={featureSpot?.title || 'Verified spot near you'}
                  featuredHref={featureSpot ? `/app/spot/${featureSpot._id}` : '/app/search'}
                  locality={featureSpot?.locality || 'Bengaluru'}
                  price={featureSpot?.pricePerHour ?? 45}
                  rating={Number(featureSpot?.rating || rating)}
                />
              </motion.div>
            </div>
          </section>

          <section className="border-y border-line bg-surface">
            <div className="mx-auto grid max-w-[1280px] grid-cols-2 divide-x divide-line px-5 md:grid-cols-4 md:px-10">
              {[
                { value: spots.length ? String(spots.length) : '—', label: 'live spots near Bengaluru' },
                { value: spots.length ? rating.toFixed(1) : '—', label: 'average spot rating' },
                { value: '12%', label: 'platform fee, paid by drivers' },
                { value: INR(0), label: 'to list your spot' },
              ].map((stat) => (
                <div key={stat.label} className="px-4 py-6 first:pl-0 last:pr-0 md:py-8">
                  <p className="font-display text-[32px] font-bold leading-none tracking-[-0.04em]">{stat.value}</p>
                  <p className="mt-2 text-[11px] text-ink-2">{stat.label}</p>
                </div>
              ))}
            </div>
          </section>

          <section ref={marqueeRef} data-testid="landing-marquee" className={`overflow-hidden border-b border-black bg-black py-3 ${marqueeInView ? '' : 'pause-animations'}`}>
            <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
              {[0, 1].map((group) => (
                <div key={group} className="flex gap-10">
                  {['Your parking should pay for itself.', 'Listed by verified hosts.', 'Booked by verified drivers.', 'Payment held until checkout.', 'QR or OTP entry at the gate.'].map((item) => (
                    <span key={item} className="inline-flex items-center gap-3 font-display text-[11px] font-bold text-on-dark">
                      <span className="h-1 w-1 rounded-2xl bg-accent" /> {item}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section id="calculator" className="mx-auto max-w-[1280px] scroll-mt-24 px-5 py-10 md:px-10 md:py-[120px]">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
              <div>
                <p className="eyebrow text-accent">Host earnings</p>
                <h2 className="section-title mt-3">A few empty hours. A meaningful second income.</h2>
                <p className="mt-4 max-w-lg text-[17px] leading-7 text-ink-2">Move the sliders. The math stays honest: drivers pay the base price plus platform fee and GST on the fee; hosts keep the base.</p>
                <div className="mt-6 grid max-w-md grid-cols-2 gap-3">
                  <div className="rounded-card border border-line bg-surface p-4"><p className="text-[11px] text-ink-2">Per day</p><p className="mt-2 font-display text-2xl font-bold">{INR(price)}</p></div>
                  <div className="rounded-card border border-line bg-surface p-4"><p className="text-[11px] text-ink-2">Weekdays</p><p className="mt-2 font-display text-2xl font-bold">{days}</p></div>
                </div>
                <Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 font-display text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">
                  List your spot <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <div className="mt-8 max-w-md"><EmptyWindowClock /></div>
              </div>
              <Card className="p-6 md:p-8">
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

          <section id="how-it-works" className="scroll-mt-24 border-y border-line bg-surface">
            <div className="mx-auto max-w-[1280px] px-5 py-10 md:px-10 md:py-[120px]">
              <div className="max-w-2xl">
                <p className="eyebrow text-accent">How it works</p>
                <h2 className="section-title mt-3">Two sides, one verified spot.</h2>
                <p className="mt-4 text-[15px] leading-6 text-ink-2">Drivers look for a place to park. Hosts put empty space to work. Both meet at the same live listing.</p>
              </div>
              <div className="mt-10 grid gap-8 md:mt-14 lg:grid-cols-[0.72fr_1.28fr] lg:items-center">
                <div className="hidden rounded-card border border-line bg-surface p-6 lg:block">
                  <ParkingSlot3D />
                  <p className="mt-4 text-center font-display text-[13px] font-bold">Your slot, live in one tap.</p>
                </div>
                <div className="grid min-w-0 gap-6 border-t border-black pt-2 sm:grid-cols-2 sm:gap-8">
                  {[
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
                        ['02', 'Go live instantly', 'Nearby drivers see it on the map once it is approved.'],
                        ['03', 'Get paid after checkout', 'Your base price stays yours; the fee is on top.'],
                      ],
                      cta: 'List your spot',
                      to: token ? '/app/list' : '/auth',
                      state: { role: 'host' },
                    },
                  ].map((path) => (
                    <motion.div key={path.label} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.35 }} className="min-w-0 pt-4">
                      <p className="eyebrow text-accent">{path.label}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <path.icon size={18} className="shrink-0 text-accent" aria-hidden="true" />
                        <h3 className="font-display text-xl font-bold tracking-[-0.02em]">{path.title}</h3>
                      </div>
                      <ol className="mt-3 divide-y divide-line border-y border-line">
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
                      <Link to={path.to} state={path.state} className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 font-display text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">
                        {path.cta} <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section ref={liveMapRef} id="live-map" className={`mx-auto max-w-[1280px] scroll-mt-24 px-5 py-10 md:px-10 md:py-[120px] ${liveMapInView ? '' : 'pause-animations'}`}>
            <div className="grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:items-end">
              <div className="min-w-0">
                <p className="eyebrow flex items-center gap-2 text-accent"><span className="h-1.5 w-1.5 animate-pulse rounded-2xl bg-accent" /> Live in Bengaluru</p>
                <h2 className="section-title mt-3">Real spots, available right now.</h2>
                <p className="mt-4 max-w-md text-[17px] leading-7 text-ink-2">
                  {spots.length
                    ? `${spots.length} verified ${spots.length === 1 ? 'spot is' : 'spots are'} live near you. When one is booked, it leaves the map for everyone.`
                    : 'Every pin is an approved slot. Live availability changes as drivers book and hosts pause their space.'}
                </p>
                {featureSpot && (
                  <Link
                    to={`/app/spot/${featureSpot._id}`}
                    aria-label={`View featured spot ${featureSpot.title}`}
                    className="mt-6 block rounded-card border border-line bg-surface p-4 transition-colors hover:border-black"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="eyebrow text-accent">Featured spot</p>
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
                      <span className="inline-flex items-center gap-1"><Star size={13} className="fill-accent text-accent" aria-hidden="true" /> {Number(featureSpot.rating || rating).toFixed(1)} rating</span>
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
                  </Link>
                )}
                <Link to="/app/search" className="mt-6 block sm:inline-block">
                  <Button className="w-full sm:w-auto">Explore all spots <ArrowRight size={17} aria-hidden="true" /></Button>
                </Link>
              </div>
              <div className="rounded-card border border-line bg-surface p-2 md:p-3">
                <SpotMap spots={spots.slice(0, 18)} center={BLR} height="420px" />
              </div>
            </div>
          </section>

          <section className="cred-invert">
            <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-10 md:px-10 md:py-[120px] lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
              <div>
                <p className="eyebrow text-accent">For hosts and buildings</p>
                <h2 className="mt-4 max-w-2xl font-display text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-on-dark md:text-[70px]">
                  Buildings sleep. <span className="font-editorial font-normal">Parking needn't.</span>
                </h2>
                <p className="mt-5 max-w-xl text-[17px] leading-7 text-on-dark/70">List a single spot or a whole building. Set your hours and your price, keep the base fare, and get paid after every checkout.</p>
                <div className="mt-7 flex flex-wrap gap-2">
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">Individual spots</span>
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">Bulk building listings</span>
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">Night mode</span>
                </div>
              </div>
              <div className="rounded-card border border-on-dark/20 bg-on-dark p-6 text-black md:p-8">
                <div className="flex items-center justify-between"><p className="eyebrow text-ink-2">Bulk mode</p><Building2 size={20} className="text-accent" aria-hidden="true" /></div>
                <p className="mt-5 font-display text-3xl font-bold tracking-[-0.03em]">Built for buildings with 100+ spots.</p>
                <ul className="mt-5 space-y-3 text-[13px] text-ink-2">
                  <li className="flex items-center gap-2"><BadgeCheck size={14} className="shrink-0 text-accent" aria-hidden="true" /> Auto-list in the evening, pause in the morning</li>
                  <li className="flex items-center gap-2"><CalendarDays size={14} className="shrink-0 text-accent" aria-hidden="true" /> Resident monthly passes</li>
                  <li className="flex items-center gap-2"><ShieldCheck size={14} className="shrink-0 text-accent" aria-hidden="true" /> Guard QR and OTP checks</li>
                </ul>
                <Link to={token ? '/app/host/bulk' : '/auth'} state={{ role: 'host' }} className="btn btn-primary mt-6 w-full">List a building <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-[1280px] px-5 py-10 md:px-10 md:py-[120px]">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="eyebrow text-accent">Trust built in</p>
                <h2 className="section-title mt-3">Safe at every step.</h2>
                <p className="mt-4 text-[15px] leading-6 text-ink-2">From payment to the gate, every booking runs on rules you can see.</p>
              </div>
              {spots.length > 0 && (
                <p className="flex items-center gap-2 font-display text-[13px] font-bold">
                  <Star size={16} className="fill-accent text-accent" aria-hidden="true" />
                  {rating.toFixed(1)} average spot rating
                </p>
              )}
            </div>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {[
                { icon: ShieldCheck, title: 'Money held until checkout', body: 'Drivers pay into escrow. Hosts are paid only after the booking is checked out.' },
                { icon: Clock, title: 'Entry that works offline', body: 'Show a QR pass or share a four-digit gate OTP. Guards can verify even without internet at the gate.' },
                { icon: Car, title: 'One slot, one booking', body: 'When a spot is booked or a host pauses it, it leaves the map for everyone right away.' },
              ].map((item) => (
                <div key={item.title} className="border-t border-black pt-5">
                  <item.icon size={20} className="text-accent" aria-hidden="true" />
                  <h3 className="mt-5 font-display text-lg font-bold">{item.title}</h3>
                  <p className="mt-2 text-[15px] leading-6 text-ink-2">{item.body}</p>
                </div>
              ))}
            </div>
          </section>
        </main>

        <footer className="border-t border-line bg-surface">
          <div className="mx-auto max-w-[1280px] px-5 py-10 md:px-10">
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
              <div>
                <Logo />
                <p className="mt-3 max-w-xs text-[13px] text-ink-2">Your empty parking should earn for you. Built for Bengaluru and Mumbai.</p>
              </div>
              <div>
                <p className="label">Explore</p>
                <ul className="mt-3 space-y-2 text-[12px] font-bold">
                  <li><Link to="/app/search" className="hover:underline">Find parking</Link></li>
                  <li><a href="#how-it-works" onClick={(e) => scrollToSection(e, 'how-it-works')} className="hover:underline">How it works</a></li>
                  <li><a href="#live-map" onClick={(e) => scrollToSection(e, 'live-map')} className="hover:underline">Live map</a></li>
                </ul>
              </div>
              <div>
                <p className="label">For hosts</p>
                <ul className="mt-3 space-y-2 text-[12px] font-bold">
                  <li><Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="hover:underline">List your spot</Link></li>
                  <li><a href="#calculator" onClick={(e) => scrollToSection(e, 'calculator')} className="hover:underline">Earnings calculator</a></li>
                  <li><Link to={token ? '/app/host/bulk' : '/auth'} state={{ role: 'host' }} className="hover:underline">Bulk mode</Link></li>
                </ul>
              </div>
              <div>
                <p className="label">Account</p>
                <ul className="mt-3 space-y-2 text-[12px] font-bold">
                  <li><Link to={token ? '/app/search' : '/auth'} className="hover:underline">{token ? 'Open app' : t('login')}</Link></li>
                  <li><Link to="/guard" className="hover:underline">Guard console</Link></li>
                  <li><Link to="/admin" className="hover:underline">Admin</Link></li>
                </ul>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[12px] text-ink-2">
              <span>© {new Date().getFullYear()} SpotEarn</span>
              <span>Bengaluru · Mumbai</span>
            </div>
          </div>
        </footer>
      </div>
    </PageTransition>
  );
}
