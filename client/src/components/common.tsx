import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BadgeCheck, Camera, Car, MapPin, ShieldCheck, Star, Zap } from 'lucide-react';
import type { Spot, BookingStatus } from '../lib/types';
import { INR, money } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { cn } from '../lib/cn';
import { Badge } from './ui';

export function CountUp({ value, prefix = '₹', duration = 900, className }: { value: number; prefix?: string; duration?: number; className?: string }) {
  const [display, setDisplay] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick); else prev.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <span className={className}>{prefix}{display.toLocaleString('en-IN')}</span>;
}

export function StatCard({ label, value, icon, accent }: { label: string; value: ReactNode; icon?: ReactNode; accent?: boolean }) {
  return (
    <div className={cn('card p-5', accent && 'border-accent bg-tint')}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-[11px] font-bold text-ink-2">{label}</p>
        {icon && <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface text-accent">{icon}</span>}
      </div>
      <div className="mt-3 font-display text-[32px] font-bold leading-none tracking-[-0.03em]">{value}</div>
    </div>
  );
}

const STATUS_STYLES: Record<string, { tone: 'yellow' | 'dark' | 'green' | 'neutral' | 'red'; label: string }> = {
  hold: { tone: 'yellow', label: 'Held' },
  confirmed: { tone: 'dark', label: 'Confirmed' },
  checkedIn: { tone: 'green', label: 'Checked in' },
  checkedOut: { tone: 'neutral', label: 'Completed' },
  cancelled: { tone: 'red', label: 'Cancelled' },
  noShow: { tone: 'red', label: 'No show' },
};

export function StatusBadge({ status }: { status: BookingStatus | string }) {
  const config = STATUS_STYLES[status] || { tone: 'neutral' as const, label: String(status) };
  return <Badge tone={config.tone}>{config.label}</Badge>;
}

export function PriceBreakdown({ base, compact }: { base: number; compact?: boolean }) {
  const b = money(base);
  const { t } = useI18n();
  return (
    <div className={cn('space-y-2.5 text-[15px]', compact && 'text-[13px]')}>
      <div className="flex justify-between gap-4"><span className="text-ink-2">{t('base')}</span><span className="font-bold">{INR(b.base)}</span></div>
      <div className="flex justify-between gap-4"><span className="text-ink-2">{t('platformFee')}</span><span>{INR(b.commission, { decimals: true })}</span></div>
      <div className="flex justify-between gap-4"><span className="text-ink-2">{t('gst')}</span><span>{INR(b.gst, { decimals: true })}</span></div>
      <div className="flex justify-between gap-4 border-t border-line pt-3 font-display text-lg font-bold">
        <span>{t('total')}</span><span>{INR(b.total, { decimals: true })}</span>
      </div>
      <p className="text-[11px] leading-5 text-ink-2">{t('youKeep')} {INR(b.hostEarning)} · {t('hostEarningNote')}</p>
    </div>
  );
}

export function EmptyWindowClock() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.25 });
  const reduceMotion = useReducedMotion();
  const animate = Boolean(inView && !reduceMotion);

  return (
    <div ref={ref} className="card relative overflow-hidden p-6">
      <p className="eyebrow text-accent">09:00 → 19:00</p>
      <p className="mt-2 font-display text-xl font-bold tracking-[-0.02em]">10 hours empty every weekday</p>
      <div className="mt-6 flex items-end gap-1" aria-hidden="true">
        {Array.from({ length: 24 }).map((_, hour) => (
          <div
            key={hour}
            className={cn('flex-1 rounded-t-sm', hour >= 9 && hour < 19 ? 'bg-accent' : 'bg-line')}
            style={{ height: `${18 + (hour % 6) * 6}px` }}
          />
        ))}
      </div>
      <div className="mt-3 flex justify-between text-[11px] text-ink-2"><span>12 am</span><span>9 am</span><span>7 pm</span><span>11 pm</span></div>
      <motion.div
        data-testid="empty-window-hand"
        className="absolute right-6 top-6 h-10 w-10 rounded-2xl border border-line"
        animate={animate ? { rotate: 360 } : { rotate: 0 }}
        transition={animate ? { repeat: Infinity, duration: 24, ease: 'linear' } : { duration: 0.2 }}
        aria-hidden="true"
      >
        <span className="absolute left-1/2 top-1/2 h-1 w-3.5 origin-left -translate-y-1/2 rounded bg-accent" />
      </motion.div>
    </div>
  );
}

export function ParkingSlot3D() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.25 });
  const reduceMotion = useReducedMotion();
  const animate = Boolean(inView && !reduceMotion);

  return (
    <div
      ref={ref}
      data-testid="parking-slot-scene"
      className={cn('group relative mx-auto h-56 w-56 animate-float [perspective:900px] sm:h-64 sm:w-64', !animate && 'pause-animations')}
    >
      <div className="relative h-full w-full [transform-style:preserve-3d] [transform:rotateX(46deg)_rotateZ(-16deg)] transition-transform duration-700 group-hover:[transform:rotateX(52deg)_rotateZ(-20deg)]">
        <div className="absolute inset-0 rounded-card border-2 border-black bg-tint" />
        <div className="absolute inset-4 rounded-2xl border border-dashed border-accent/50" />
        <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-line" />
        <div className="absolute bottom-8 left-6 right-6 h-28 rounded-2xl border-2 border-black bg-surface" />
        <div className="absolute bottom-14 left-1/2 flex -translate-x-1/2 items-center gap-2">
          <Car className="text-black" size={48} aria-hidden="true" />
        </div>
        <span className="absolute right-3 top-3 rounded-lg border border-black bg-surface px-2 py-1 font-display text-[10px] font-bold">P-24</span>
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 font-display text-3xl font-bold text-black/10">P</span>
      </div>
    </div>
  );
}

export function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  return (
    <motion.div
      className={cn('[transform-style:preserve-3d]', className)}
      style={{ transform: `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
      onMouseMove={(e) => {
        if (window.matchMedia('(hover: none)').matches) return;
        const rect = e.currentTarget.getBoundingClientRect();
        setTilt({ x: -((e.clientY - rect.top) / rect.height - 0.5) * 5, y: ((e.clientX - rect.left) / rect.width - 0.5) * 5 });
      }}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      transition={{ type: 'spring', stiffness: 220, damping: 24 }}
    >
      {children}
    </motion.div>
  );
}

export function SpotCard({ spot, index = 0, query }: { spot: Spot; query?: string; index?: number }) {
  const { t } = useI18n();
  const href = `/app/spot/${spot._id}${query ? `?${query}` : ''}`;
  return (
    <motion.article initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * 0.04, 0.24) }}>
      <TiltCard>
        <Link to={href} className="card card-hover group block overflow-hidden" aria-label={`View ${spot.title}`}>
          <div className="relative h-52 w-full overflow-hidden bg-tint">
            {spot.photos?.[0] ? (
              <img src={spot.photos[0]} alt={spot.title} className="editorial-image h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]" loading="lazy" />
            ) : (
              <div className="grid h-full w-full place-items-center font-display text-6xl font-bold text-accent/30">P</div>
            )}
            <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-2xl border border-line bg-surface px-2.5 py-1 font-display text-[10px] font-bold text-black">
                <span className={cn('h-1.5 w-1.5 rounded-2xl', spot.availableNow === false || spot.activeStatus === 'BOOKED' ? 'bg-black' : 'bg-accent')} /> {spot.availableNow === false || spot.activeStatus === 'BOOKED' ? 'Busy now' : t('available')}
              </span>
              {spot.isBulk && (
                <span className="inline-flex items-center rounded-2xl border border-black bg-black px-2.5 py-1 font-display text-[10px] font-bold text-on-dark">
                  {spot.availableSlots ?? spot.capacity} slots
                </span>
              )}
            </div>
            <span className="absolute right-3 top-3 rounded-2xl border border-line bg-surface px-2.5 py-1 font-display text-[10px] font-bold text-ink-2">
              {spot.distanceKm != null ? `${spot.distanceKm.toFixed(1)} km` : spot.locality}
            </span>
          </div>

          <div className="p-5">
            <p className="font-display text-[10px] font-bold tracking-[0.08em] text-ink-2">{spot.locality || spot.city}</p>
            <div className="mt-1 flex items-start justify-between gap-3">
              <h3 className="line-clamp-1 font-display text-lg font-bold tracking-[-0.02em]">{spot.title}</h3>
              <div className="shrink-0 text-right">
                <p className="font-display text-2xl font-bold leading-none tracking-[-0.03em]">{INR(spot.pricePerHour)}</p>
                <p className="mt-1 text-[10px] text-ink-2">{t('perHour')}</p>
              </div>
            </div>
            <p className="mt-1 line-clamp-1 text-[13px] text-ink-2">{spot.buildingName || spot.address}</p>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-ink-2">
              <span className="inline-flex items-center gap-1"><Star size={12} className="fill-accent text-accent" aria-hidden="true" /> <span className="font-bold text-black">{spot.rating?.toFixed(1) || 'New'}</span></span>
              <span className="inline-flex items-center gap-1"><BadgeCheck size={12} className="text-accent" aria-hidden="true" /> {spot.host?.name || 'Verified host'}</span>
              {spot.autoSchedule && <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden="true" /> {spot.autoSchedule.start}–{spot.autoSchedule.end}</span>}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {spot.amenities?.covered && <span className="chip"><ShieldCheck size={11} aria-hidden="true" /> {t('covered')}</span>}
              {spot.amenities?.cctv && <span className="chip"><Camera size={11} aria-hidden="true" /> CCTV</span>}
              {spot.amenities?.evCharging && <span className="chip"><Zap size={11} aria-hidden="true" /> EV</span>}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
              <span className="text-[11px] text-ink-2">Free cancellation · OTP entry</span>
              <span className="inline-flex items-center gap-1 font-display text-[12px] font-bold underline decoration-accent decoration-2 underline-offset-4">
                View spot <ArrowUpRight size={13} aria-hidden="true" />
              </span>
            </div>
          </div>
        </Link>
      </TiltCard>
    </motion.article>
  );
}

export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}
