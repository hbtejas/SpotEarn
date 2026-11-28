import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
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

        <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-xl">
          <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-4 px-5 md:px-10">
            <Logo />
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Landing navigation">
              <a href="#how-it-works" className="rounded-lg px-3 py-2 font-display text-[13px] font-bold text-ink-2 hover:text-black">How it works</a>
              <a href="#calculator" className="rounded-lg px-3 py-2 font-display text-[13px] font-bold text-ink-2 hover:text-black">Earnings</a>
              <a href="#live-map" className="rounded-lg px-3 py-2 font-display text-[13px] font-bold text-ink-2 hover:text-black">Explore</a>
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
                ['10 hours', 'empty every weekday'],
                ['₹3,000', 'monthly host potential'],
                ['12%', 'platform fee, no surprises'],
                ['₹0', 'cost to list your spot'],
              ].map(([value, label]) => (
                <div key={label} className="px-4 py-6 first:pl-0 last:pr-0 md:py-8">
                  <p className="font-display text-[32px] font-bold leading-none tracking-[-0.04em]">{value}</p>
                  <p className="mt-2 text-[11px] text-ink-2">{label}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="overflow-hidden border-b border-line bg-black py-3">
            <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
              {[0, 1].map((group) => (
                <div key={group} className="flex gap-10">
                  {['Empty by day. Earning by default.', 'Verified drivers. Escrowed payments.', '120 office spots in Bellandur.', 'Listed in one tap. Live in seconds.', 'Your parking should pay for itself.'].map((item) => (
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
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
                <div>
                  <p className="eyebrow text-accent">How it works</p>
                  <h2 className="section-title mt-3 max-w-2xl">Three steps from empty to earning.</h2>
                </div>
                <Link to={token ? '/app/list' : '/auth'} state={{ role: 'host' }} className="font-display text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">Become a host</Link>
              </div>
              <div className="mt-10 grid gap-8 md:mt-14 lg:grid-cols-[0.72fr_1.28fr] lg:items-center">
                <div className="hidden rounded-card border border-line bg-surface p-6 lg:block">
                  <ParkingSlot3D />
                  <p className="mt-4 text-center font-display text-[13px] font-bold">Your slot, live in one tap.</p>
                </div>
                <div className="border-t border-black">
                  {[
                    { number: '01', icon: Sparkles, title: t('step1'), body: t('step1b') },
                    { number: '02', icon: MapPin, title: t('step2'), body: t('step2b') },
                    { number: '03', icon: Wallet, title: t('step3'), body: t('step3b') },
                  ].map((step) => (
                    <motion.div key={step.number} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.35 }} className="flex gap-4 border-b border-line py-6 md:gap-8 md:py-8">
                      <div className="flex w-10 shrink-0 flex-col items-center gap-2">
                        <span className="font-display text-[11px] font-bold text-ink-2">{step.number}</span>
                        <step.icon size={18} className="text-accent" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="font-display text-xl font-bold tracking-[-0.02em]">{step.title}</h3>
                        <p className="mt-2 max-w-xl text-[15px] leading-6 text-ink-2">{step.body}</p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section id="live-map" className="mx-auto max-w-[1280px] scroll-mt-24 px-5 py-10 md:px-10 md:py-[120px]">
            <div className="grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:items-end">
              <div>
                <p className="eyebrow flex items-center gap-2 text-accent"><span className="h-1.5 w-1.5 animate-pulse rounded-2xl bg-accent" /> Live in Bengaluru</p>
                <h2 className="section-title mt-3">{spots.length || 12} verified spots, right now.</h2>
                <p className="mt-4 max-w-md text-[17px] leading-7 text-ink-2">Every pin is a real, approved slot. The moment one is booked, it leaves the map for everyone.</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <span className="chip border-accent bg-tint text-black">Covered and open</span>
                  <span className="chip">CCTV verified</span>
                  <span className="chip">EV ready</span>
                  <span className="chip">Monthly passes</span>
                </div>
                <Link to="/app/search" className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 font-display text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">
                  Browse all spots <ArrowRight size={15} aria-hidden="true" />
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
                <p className="eyebrow text-accent">After hours</p>
                <h2 className="mt-4 max-w-2xl font-display text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-on-dark md:text-[70px]">
                  Buildings sleep. <span className="font-editorial font-normal">Parking needn't.</span>
                </h2>
                <p className="mt-5 max-w-xl text-[17px] leading-7 text-on-dark/70">Turn unused office parking into resident passes after 8 pm. Bulk-list 100+ spots with night mode, automatic schedules and a single monthly price.</p>
                <div className="mt-7 flex flex-wrap gap-2">
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">120 shared spots</span>
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">8 pm – 8 am</span>
                  <span className="rounded-2xl border border-on-dark/25 px-3 py-1.5 font-display text-[11px] font-bold text-on-dark">₹999 / month</span>
                </div>
              </div>
              <div className="rounded-card border border-on-dark/20 bg-on-dark p-6 text-black md:p-8">
                <div className="flex items-center justify-between"><p className="eyebrow text-ink-2">Office mode</p><Building2 size={20} className="text-accent" aria-hidden="true" /></div>
                <p className="mt-5 font-display text-3xl font-bold tracking-[-0.03em]">Built for buildings with 100+ spots.</p>
                <ul className="mt-5 space-y-3 text-[13px] text-ink-2">
                  <li className="flex items-center gap-2"><BadgeCheck size={14} className="text-accent" /> Auto-list at 8 pm, pause at 8 am</li>
                  <li className="flex items-center gap-2"><CalendarDays size={14} className="text-accent" /> Resident monthly passes</li>
                  <li className="flex items-center gap-2"><ShieldCheck size={14} className="text-accent" /> Guard QR/OTP verification</li>
                </ul>
                <Link to={token ? '/app/host/bulk' : '/auth'} state={{ role: 'host' }} className="btn btn-primary mt-6 w-full">List a building <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-[1280px] px-5 py-10 md:px-10 md:py-[120px]">
            <div className="grid gap-8 md:grid-cols-3">
              {[
                { icon: ShieldCheck, title: 'Escrow, not promises', body: 'Hosts are paid after checkout. Drivers know the money is held safely until the stay is complete.' },
                { icon: Clock, title: 'A pass that works offline', body: 'QR entry with a 4-digit OTP fallback. Guards can verify even when the gate has no internet.' },
                { icon: Car, title: 'Real availability, live', body: 'A booked slot disappears for everyone immediately. No double bookings, no wasted trips.' },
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
          <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-10">
            <div>
              <Logo />
              <p className="mt-3 max-w-sm text-[13px] text-ink-2">Your empty parking should earn for you. Built for Bengaluru and Mumbai.</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-bold">
              <Link to="/guard" className="hover:underline">Guard console</Link>
              <Link to="/admin" className="hover:underline">Admin</Link>
              <Link to="/auth" className="hover:underline">Login</Link>
              <span className="text-ink-2">© {new Date().getFullYear()} SpotEarn</span>
            </div>
          </div>
        </footer>
      </div>
    </PageTransition>
  );
}
