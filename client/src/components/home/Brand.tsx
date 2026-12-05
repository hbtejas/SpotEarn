import { Link } from 'react-router-dom';
import LogoMark from '../LogoMark';
import { cn } from '../../lib/cn';

export function Brand({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <Link
      to="/"
      aria-label="SpotEarn home"
      className={cn('inline-flex min-h-[44px] shrink-0 items-center gap-2.5', className)}
    >
      <span className="shrink-0 text-black"><LogoMark size={36} /></span>
      {!compact && (
        <span className="hidden font-display text-xl font-bold tracking-[-0.03em] text-black min-[360px]:inline">
          SpotEarn<span className="text-accent">.</span>
        </span>
      )}
    </Link>
  );
}
