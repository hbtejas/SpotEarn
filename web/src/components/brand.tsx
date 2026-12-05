import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('h-9 w-9', className)} aria-hidden="true">
      <rect width="40" height="40" rx="8" fill="#496D21" />
      <path d="M8.75 31V9.5h22.5V31" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.5 27V16h5.7c3.1 0 4.9 1.5 4.9 4.3s-1.8 4.3-4.9 4.3h-2.7V27h-3Z" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="31" cy="9" r="3" fill="#E96C2F" />
      <path d="M17 34l3 3 3-3" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link to="/" className={cn('inline-flex items-center gap-2.5', className)} aria-label="SpotEarn home">
      <LogoMark />
      {!compact && <span className="font-extrabold tracking-[-0.04em] text-lg">SpotEarn</span>}
    </Link>
  );
}
