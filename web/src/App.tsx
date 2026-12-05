import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { Spinner } from '@/components/ui/skeleton';
import { useAuth, type Role } from '@/lib/auth';

const LandingPage = lazy(() => import('@/pages/LandingPage'));
const AuthPage = lazy(() => import('@/pages/AuthPage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const SpotDetailPage = lazy(() => import('@/pages/SpotDetailPage'));
const BookingPage = lazy(() => import('@/pages/BookingPage'));
const BookingDetailPage = lazy(() => import('@/pages/BookingDetailPage'));
const SessionPage = lazy(() => import('@/pages/SessionPage'));
const HostDashboardPage = lazy(() => import('@/pages/HostDashboardPage'));
const EarningsPage = lazy(() => import('@/pages/EarningsPage'));
const AddSpotPage = lazy(() => import('@/pages/AddSpotPage'));
const BulkModePage = lazy(() => import('@/pages/BulkModePage'));
const BookingsPage = lazy(() => import('@/pages/BookingsPage'));
const GuardPage = lazy(() => import('@/pages/GuardPage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));
const GovPage = lazy(() => import('@/pages/GovPage'));
const PilotPage = lazy(() => import('@/pages/PilotPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));
const LegalPage = lazy(() => import('@/pages/LegalPage'));
const CareersPage = lazy(() => import('@/pages/CareersPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

function RouteLoading() {
  return <AppShell><div className="grid min-h-[50vh] place-items-center"><Spinner className="h-8 w-8 text-primary" /></div></AppShell>;
}

function RequireAuth({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { profile, loading, isAuthenticated } = useAuth();
  const location = useLocation();
  if (loading) return <div className="grid min-h-[60vh] place-items-center"><Spinner className="h-8 w-8 text-primary" /></div>;
  if (!isAuthenticated || !profile) return <Navigate to={`/auth?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (roles && !roles.includes(profile.role)) return <AppShell><div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-6 text-center"><h1 className="text-xl font-extrabold">Access not available</h1><p className="mt-2 text-sm text-muted-foreground">Your account does not have permission to open this area.</p></div></AppShell>;
  return <>{children}</>;
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoading />}>
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/search" element={<SearchPage />} />
      <Route path="/spot/:id" element={<SpotDetailPage />} />
      <Route path="/book/:spotId" element={<RequireAuth><BookingPage /></RequireAuth>} />
      <Route path="/bookings" element={<RequireAuth><BookingsPage /></RequireAuth>} />
      <Route path="/earnings" element={<RequireAuth><EarningsPage /></RequireAuth>} />
      <Route path="/bookings/:id" element={<RequireAuth><BookingDetailPage /></RequireAuth>} />
      <Route path="/session/:id" element={<RequireAuth><SessionPage /></RequireAuth>} />
      <Route path="/host" element={<RequireAuth roles={['driver','host','admin']}><HostDashboardPage /></RequireAuth>} />
      <Route path="/host/add" element={<RequireAuth roles={['host','admin']}><AddSpotPage /></RequireAuth>} />
      <Route path="/host/bulk" element={<RequireAuth roles={['host','admin']}><BulkModePage /></RequireAuth>} />
      <Route path="/host/earnings" element={<RequireAuth roles={['host','admin']}><HostDashboardPage initialTab="earnings" /></RequireAuth>} />
      <Route path="/guard" element={<RequireAuth roles={['guard','admin']}><GuardPage /></RequireAuth>} />
      <Route path="/admin" element={<RequireAuth roles={['admin']}><AdminPage /></RequireAuth>} />
      <Route path="/gov" element={<RequireAuth roles={['gov','admin']}><GovPage /></RequireAuth>} />
      <Route path="/pilot" element={<PilotPage />} />
      <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
      <Route path="/careers" element={<CareersPage />} />
      <Route path="/legal/:type" element={<LegalPage />} />
      <Route path="*" element={<AppShell><NotFoundPage /></AppShell>} />
    </Routes>
    </Suspense>
  );
}
