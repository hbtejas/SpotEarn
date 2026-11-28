import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Car, ListPlus, LogOut, Menu, Search, Shield, User as UserIcon, Wallet } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { useI18n } from '../lib/i18n';
import { connectSocket, disconnectSocket, getSocket, useSocketEvent } from '../lib/socket';
import { Modal } from './ui';
import LogoMark from './LogoMark';
import { cn } from '../lib/cn';
import type { Notification } from '../lib/types';

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="SpotEarn home">
      <span className="shrink-0 text-black"><LogoMark size={36} /></span>
      {!compact && (
        <span className="hidden font-display text-xl font-bold tracking-[-0.03em] text-black sm:inline">
          SpotEarn<span className="text-accent">.</span>
        </span>
      )}
    </Link>
  );
}

export function ProtectedRoute() {
  const token = useAuth((s) => s.token);
  const location = useLocation();
  if (!token) return <Navigate to="/auth" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

function NotificationBell() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
    refetchInterval: 30000,
  });
  useSocketEvent<Notification>('notification', () => {
    qc.invalidateQueries({ queryKey: ['notifications'] });
  });
  const notifications: Notification[] = data?.notifications || [];
  const unread = data?.unread || 0;
  const markRead = async () => {
    await api.patch('/notifications/read');
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="relative grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface text-ink-2 transition-colors hover:border-black hover:text-black"
        aria-label={`${t('notifications')}${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-2xl bg-accent px-1 font-display text-[10px] font-bold text-black">
            {unread}
          </span>
        )}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('notifications')}>
        <div className="mb-4 flex justify-end">
          <button onClick={markRead} className="text-[13px] font-bold underline decoration-accent decoration-2 underline-offset-4">
            {t('markAllRead')}
          </button>
        </div>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {notifications.length === 0 && <p className="py-10 text-center text-[15px] text-ink-2">{t('noNotifications')}</p>}
          {notifications.map((n) => (
            <div key={n._id} className={cn('rounded-2xl border p-4', n.read ? 'border-line bg-surface' : 'border-accent bg-tint')}>
              <p className="font-display text-[15px] font-bold">{n.title}</p>
              <p className="mt-1 text-[13px] text-ink-2">{n.body}</p>
              <p className="mt-2 text-[11px] text-ink-2">{new Date(n.createdAt).toLocaleString('en-IN')}</p>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

const navItems = [
  { to: '/app/search', key: 'search', icon: Search },
  { to: '/app/bookings', key: 'bookings', icon: Car },
  { to: '/app/list', key: 'listMySpot', icon: ListPlus },
  { to: '/app/earnings', key: 'earnings', icon: Wallet },
  { to: '/app/profile', key: 'profile', icon: UserIcon },
];

export function AppShell() {
  const { t } = useI18n();
  const user = useAuth((s) => s.user);
  const token = useAuth((s) => s.token);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (!token) return;
    const socket = connectSocket(token);
    socket.emit('join-city', 'Bengaluru');
  }, [token]);

  useEffect(() => {
    const onUnauthorized = () => { logout(); navigate('/auth'); };
    const onTokenRefreshed = (event: Event) => {
      const token = (event as CustomEvent<{ token: string }>).detail?.token;
      const socket = getSocket();
      if (socket && token) {
        socket.auth = { token };
        if (socket.connected) socket.disconnect().connect();
      }
    };
    window.addEventListener('spotearn:unauthorized', onUnauthorized);
    window.addEventListener('spotearn:token-refreshed', onTokenRefreshed as EventListener);
    return () => {
      window.removeEventListener('spotearn:unauthorized', onUnauthorized);
      window.removeEventListener('spotearn:token-refreshed', onTokenRefreshed as EventListener);
    };
  }, [logout, navigate]);

  useEffect(() => {
    setMenu(false);
    const main = document.getElementById('main-content');
    if (main) main.focus({ preventScroll: true });
  }, [location.pathname]);

  useSocketEvent<any>('wallet_updated', (payload) => {
    toast.success(`Wallet updated: ₹${payload.walletBalance}`);
    qc.invalidateQueries({ queryKey: ['earnings'] });
    qc.invalidateQueries({ queryKey: ['me'] });
  });
  useSocketEvent<any>('spot_booked', (booking) => {
    qc.invalidateQueries({ queryKey: ['nearby'] });
    qc.invalidateQueries({ queryKey: ['spot'] });
    const hostId = typeof booking?.hostId === 'object' ? booking.hostId?._id : booking?.hostId;
    if (hostId && hostId === user?._id) toast.success('Your spot just got booked.');
  });
  useSocketEvent<any>('spot_unlisted', () => qc.invalidateQueries({ queryKey: ['nearby'] }));
  useSocketEvent<any>('spot_listed', () => qc.invalidateQueries({ queryKey: ['nearby'] }));

  const handleLogout = () => {
    const refreshToken = localStorage.getItem('spotearn_refresh_token');
    api.post('/auth/logout', { refreshToken }).catch(() => {});
    disconnectSocket();
    logout();
    qc.clear();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-4 px-5 md:px-10">
          <div className="flex items-center gap-6">
            <Logo />
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => cn(
                    'relative rounded-lg px-3 py-2 font-display text-[13px] font-bold transition-colors',
                    isActive ? 'text-black' : 'text-ink-2 hover:text-black'
                  )}
                >
                  {({ isActive }) => (
                    <>
                      {t(item.key)}
                      {isActive && <motion.span layoutId="nav-active" className="absolute inset-x-3 -bottom-[1px] h-[2px] bg-accent" />}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <div className="relative">
              <button
                onClick={() => setMenu((v) => !v)}
                className="flex h-11 items-center gap-2 rounded-xl border border-line bg-surface py-1 pl-1 pr-3 transition-colors hover:border-black"
                aria-expanded={menu}
                aria-haspopup="menu"
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-black font-display text-sm font-bold text-on-dark">
                  {user?.name?.[0]?.toUpperCase() || 'U'}
                </span>
                <span className="hidden max-w-24 truncate text-[13px] font-bold sm:block">{user?.name?.split(' ')[0]}</span>
                <Menu size={14} className="text-ink-2 sm:hidden" aria-hidden="true" />
              </button>
              <AnimatePresence>
                {menu && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="absolute right-0 top-14 w-60 rounded-card border border-line bg-surface p-2 shadow-xl"
                  >
                    <Link role="menuitem" to="/app/profile" className="block rounded-lg px-3 py-2.5 text-sm font-bold hover:bg-tint">{t('profile')}</Link>
                    <Link role="menuitem" to="/guard" className="block rounded-lg px-3 py-2.5 text-sm font-bold hover:bg-tint">{t('guardConsole')}</Link>
                    {user?.role === 'admin' && <Link role="menuitem" to="/admin" className="block rounded-lg px-3 py-2.5 text-sm font-bold hover:bg-tint">{t('adminDashboard')}</Link>}
                    <button role="menuitem" onClick={handleLogout} className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-line px-3 py-2.5 text-left text-sm font-bold text-ink-2 hover:bg-tint hover:text-black">
                      <LogOut size={15} aria-hidden="true" /> {t('logout')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1280px] px-5 pb-28 pt-6 outline-none md:px-10 md:pt-10 lg:pb-16">
        <Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-[11px] font-bold text-ink-2" role="status">Loading…</div>}>
          <Outlet />
        </Suspense>
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Mobile navigation">
        <div className="mx-auto flex max-w-md items-stretch justify-between px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => cn('flex flex-1 flex-col items-center gap-1 px-1 py-2.5 text-[11px] font-bold', isActive ? 'text-black' : 'text-ink-2')}
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('grid h-8 w-12 place-items-center rounded-xl transition-colors', isActive ? 'bg-tint text-accent' : 'text-ink-2')}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span>{t(item.key)}</span>
                    <span className={cn('h-1 w-1 rounded-2xl', isActive ? 'bg-accent' : 'bg-transparent')} aria-hidden="true" />
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
