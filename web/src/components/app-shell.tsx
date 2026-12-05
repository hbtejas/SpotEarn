import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { CalendarDays, CarFront, LogIn, Search, UserRound, Wallet } from 'lucide-react';
import { Logo } from '@/components/brand';
import { NotificationCenter } from '@/components/notification-center';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { supabaseConfigError } from '@/lib/supabase';

const navItems = [
  { to: '/search', key: 'navSearch', icon: Search },
  { to: '/bookings', key: 'navBookings', icon: CalendarDays },
  { to: '/host', key: 'navList', icon: CarFront },
  { to: '/earnings', key: 'navEarnings', icon: Wallet },
  { to: '/profile', key: 'navProfile', icon: UserRound },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { profile, loading } = useAuth();
  const [online, setOnline] = useState(navigator.onLine);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[64px] max-w-[1280px] items-center justify-between gap-3 px-4 md:px-8">
          <Logo compact={false} />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => cn('rounded-pill px-4 py-2 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground', isActive && 'bg-secondary text-foreground')}>
                {t(item.key)}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/careers" className="hidden rounded-pill px-3 py-2 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground sm:block">Careers</Link>
            <NotificationCenter />
            {loading ? <span className="h-9 w-9 animate-pulse rounded-full bg-secondary" /> : profile ? (
              <Link to="/profile" className="grid h-10 w-10 place-items-center rounded-full bg-primary text-xs font-extrabold text-primary-foreground">{profile.name.slice(0, 1).toUpperCase()}</Link>
            ) : (
              <Button size="sm" onClick={() => navigate('/auth')}><LogIn size={15} /> {t('login')}</Button>
            )}
          </div>
        </div>
      </header>

      {supabaseConfigError && <div role="alert" className="border-b border-danger/30 bg-danger/10 px-4 py-2 text-center text-xs font-semibold text-danger">{supabaseConfigError}</div>}
      {!online && <div className="bg-primary px-4 py-2 text-center text-xs font-bold text-primary-foreground">{t('offline')}</div>}
      <main className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-6">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-card pb-[env(safe-area-inset-bottom)] shadow-lg md:hidden" aria-label="Bottom navigation">
        <div className="grid h-[68px] grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to || (item.to !== '/search' && location.pathname.startsWith(item.to));
            return (
              <Link key={item.to} to={item.to} className={cn('flex flex-col items-center justify-center gap-1 text-[9px] font-bold text-muted-foreground', active && 'text-primary')}>
                <Icon size={20} strokeWidth={active ? 2.6 : 1.8} />
                <span>{t(item.key)}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
