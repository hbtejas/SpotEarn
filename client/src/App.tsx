import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import { AppShell, ProtectedRoute } from './components/layout';
import LogoMark from './components/LogoMark';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const SpotDetailPage = lazy(() => import('./pages/SpotDetailPage'));
const BookingPage = lazy(() => import('./pages/BookingPage'));
const MyBookingsPage = lazy(() => import('./pages/MyBookingsPage'));
const BookingDetailPage = lazy(() => import('./pages/BookingDetailPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const HostListPage = lazy(() => import('./pages/HostListPage'));
const AddSpotPage = lazy(() => import('./pages/AddSpotPage'));
const BulkPage = lazy(() => import('./pages/BulkPage'));
const EarningsPage = lazy(() => import('./pages/EarningsPage'));
const PaymentsPage = lazy(() => import('./pages/PaymentsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const GuardPage = lazy(() => import('./pages/GuardPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function RouteFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <LogoMark size={52} className="animate-float text-black" />
        <span className="font-display text-[11px] font-bold text-ink-2">Loading SpotEarn…</span>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/guard" element={<GuardPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/app" element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<Navigate to="/app/search" replace />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="spot/:id" element={<SpotDetailPage />} />
            <Route path="book/:spotId" element={<BookingPage />} />
            <Route path="bookings" element={<MyBookingsPage />} />
            <Route path="booking/:id" element={<BookingDetailPage />} />
            <Route path="chat/:bookingId" element={<ChatPage />} />
            <Route path="list" element={<HostListPage />} />
            <Route path="host/add" element={<AddSpotPage />} />
            <Route path="host/edit/:id" element={<AddSpotPage />} />
            <Route path="host/bulk" element={<BulkPage />} />
            <Route path="earnings" element={<EarningsPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
