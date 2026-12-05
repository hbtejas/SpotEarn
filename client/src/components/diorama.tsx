import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { ArrowUpRight, BadgeCheck, Car, MapPin, QrCode, Star } from 'lucide-react';
import { CountUp } from './common';
import { cn } from '../lib/cn';

interface ParkingDiorama3DProps {
  liveCount: number;
  featuredTitle: string;
  featuredHref: string;
  locality: string;
  price: number;
  rating: number;
}

export default function ParkingDiorama3D({ liveCount, featuredTitle, featuredHref, locality, price, rating }: ParkingDiorama3DProps) {
  const reduceMotion = useReducedMotion();
  const isTouch = typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches;
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { amount: 0.25 });
  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const springX = useSpring(tiltX, { stiffness: 180, damping: 22 });
  const springY = useSpring(tiltY, { stiffness: 180, damping: 22 });
  const animateScene = Boolean(inView && !reduceMotion && !isTouch);

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reduceMotion || isTouch) return;
    const rect = event.currentTarget.getBoundingClientRect();
    tiltY.set(((event.clientX - rect.left) / rect.width - 0.5) * 7);
    tiltX.set(-((event.clientY - rect.top) / rect.height - 0.5) * 7);
  };

  return (
    <div>
      <div
        ref={stageRef}
        data-testid="parking-diorama"
        className={cn(
          'relative h-[380px] w-full max-w-full overflow-hidden rounded-card border border-line bg-tint shadow-sm lg:h-[540px]',
          !animateScene && 'pause-animations'
        )}
        onPointerMove={onPointerMove}
        onPointerLeave={() => { tiltX.set(0); tiltY.set(0); }}
      >
        <div className="absolute inset-0 grid place-items-center [perspective:1100px]">
          <motion.div
            className="relative h-[260px] w-[260px] [transform-style:preserve-3d] sm:h-[300px] sm:w-[300px] lg:h-[420px] lg:w-[420px]"
            style={{ rotateX: springX, rotateY: springY, transformStyle: 'preserve-3d' }}
          >
            <motion.div
              data-testid="diorama-scene"
              className="relative h-full w-full [transform-style:preserve-3d]"
              initial={{ rotateX: 15, rotateY: -5, y: 0 }}
              animate={animateScene ? { rotateX: [15, 20, 15], rotateY: [-5, 5, -5], y: [0, -8, 0] } : { rotateX: 15, rotateY: -5, y: 0 }}
              transition={animateScene
                ? { rotateX: { repeat: Infinity, duration: 8, ease: 'easeInOut' }, rotateY: { repeat: Infinity, duration: 10, ease: 'easeInOut' }, y: { repeat: Infinity, duration: 6, ease: 'easeInOut' } }
                : { duration: 0.2 }}
            >
            <div className="absolute inset-0 rounded-card border-2 border-black bg-surface/80 [transform:rotateX(55deg)] [transform-style:preserve-3d]">
              <div className="grid h-full grid-cols-3 gap-3 p-4">
                {[
                  { label: 'P-21', tone: 'neutral' },
                  { label: 'P-24', tone: 'occupied' },
                  { label: 'P-27', tone: 'available' },
                ].map((slot) => (
                  <div
                    key={slot.label}
                    className={cn(
                      'relative flex flex-col items-center justify-end rounded-xl border-2 border-dashed pb-3 font-display text-[9px] font-bold',
                      slot.tone === 'available' ? 'border-accent bg-accent/15 text-black' : slot.tone === 'occupied' ? 'border-black/30 bg-line/40 text-ink-2' : 'border-black/30 bg-canvas/50 text-ink-2'
                    )}
                  >
                    <span className="absolute left-1/2 top-1/2 h-12 w-1 -translate-x-1/2 -translate-y-1/2 rotate-90 rounded bg-black/10" />
                    {slot.label}
                    {slot.tone === 'available' && <span className="absolute -top-2 left-1/2 h-3 w-3 -translate-x-1/2 animate-pulse rounded-2xl bg-accent shadow-sm" />}
                  </div>
                ))}
              </div>
              <span className="absolute -bottom-6 left-4 font-display text-[9px] font-bold text-ink-2">ENTRY →</span>
            </div>

            <div className="absolute left-1/2 top-[42%] h-[68px] w-[104px] -translate-x-1/2 -translate-y-1/2 [transform-style:preserve-3d]" style={{ transform: 'translateZ(28px) rotateZ(-3deg)' }}>
              <div className="absolute inset-x-0 bottom-0 h-10 rounded-xl border-2 border-black bg-surface shadow-sm" />
              <div className="absolute inset-x-3 -top-4 h-8 rounded-t-2xl border-2 border-b-0 border-black bg-tint" />
              <span className="absolute bottom-1 left-2 h-2 w-2 rounded-2xl bg-black" />
              <span className="absolute bottom-1 right-2 h-2 w-2 rounded-2xl bg-black" />
            </div>

            <div className="absolute right-6 top-6 flex h-16 w-12 flex-col items-center justify-center rounded-lg border-2 border-black bg-surface text-black" style={{ transform: 'translateZ(34px)' }}>
              <QrCode size={18} aria-hidden="true" />
              <span className="mt-1 font-display text-[8px] font-bold">GATE</span>
            </div>

            <div className="absolute -bottom-1 left-1/2 h-6 w-40 -translate-x-1/2 rounded-2xl bg-black/10 blur-sm" style={{ transform: 'translateZ(-10px)' }} aria-hidden="true" />
            </motion.div>
          </motion.div>
        </div>

        <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 font-display text-[10px] font-bold shadow-sm">
          <span className="h-1.5 w-1.5 animate-pulse rounded-2xl bg-accent" /> {liveCount} live spots
        </div>

        <div data-testid="diorama-earnings" className="animate-float absolute right-4 top-4 w-[142px] rounded-card border border-line bg-surface p-3 shadow-sm">
          <p className="text-[9px] font-bold text-ink-2">Hosts earn</p>
          <CountUp value={3000} className="mt-1 font-display text-2xl font-bold leading-none" />
          <p className="mt-1 text-[9px] text-ink-2">₹150/day · 20 weekdays</p>
        </div>

        <div className="absolute right-4 top-1/2 hidden w-[124px] -translate-y-1/2 rounded-card border border-line bg-surface p-3 shadow-sm sm:block">
          <div className="flex items-center gap-2"><QrCode size={16} className="text-accent" aria-hidden="true" /><span className="font-display text-[10px] font-bold">QR + OTP</span></div>
          <p className="mt-1 text-[9px] text-ink-2">Gate entry without app login</p>
        </div>

        <div className="absolute inset-x-4 bottom-4 rounded-card border border-line bg-surface p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow text-accent">Live listing</p>
              <p className="mt-1 line-clamp-1 font-display text-[15px] font-bold">{featuredTitle}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-2">
                <MapPin size={11} aria-hidden="true" /> {locality}
                <Star size={11} className="ml-1 fill-accent text-accent" aria-hidden="true" /> {rating.toFixed(1)}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-display text-xl font-bold leading-none">₹{price}</p>
              <p className="mt-1 text-[9px] text-ink-2">per hour</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
            <span className="chip border-accent bg-tint py-0.5 text-black"><BadgeCheck size={11} aria-hidden="true" /> Verified</span>
            <Link to={featuredHref} className="inline-flex items-center gap-1 font-display text-[11px] font-bold underline decoration-accent decoration-2 underline-offset-4">
              View spot <ArrowUpRight size={12} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
      <p className="mt-3 hidden text-center text-[10px] font-bold text-ink-2 lg:block">Move your cursor to explore · <Car size={10} className="inline" aria-hidden="true" /> one slot at a time</p>
    </div>
  );
}
