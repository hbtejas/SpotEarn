import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BadgeCheck, Bike, Bookmark, Building2, Car, CreditCard, Heart, LogOut, Shield, Star, UserRound, Wallet, X } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { disconnectSocket } from '../lib/socket';
import { INR } from '../lib/format';
import { CountUp, PageTransition } from '../components/common';
import PushOptIn from '../components/PushOptIn';
import { Button, Card, Input, Select } from '../components/ui';
import type { VehicleType } from '../lib/types';

export default function ProfilePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const [name, setName] = useState(me?.name || '');
  const [vehicleNumber, setVehicleNumber] = useState(me?.vehicleNumber || '');
  const [vehicleType, setVehicleType] = useState<VehicleType>(me?.vehicleType || 'hatchback');
  const [busy, setBusy] = useState(false);

  const { data: fresh } = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/auth/me')).data });
  const savedSearchesQ = useQuery({ queryKey: ['saved-searches'], queryFn: async () => (await api.get('/saved-searches')).data });
  const favoritesQ = useQuery({ queryKey: ['favorites'], queryFn: async () => (await api.get('/favorites')).data });
  useEffect(() => {
    if (fresh && me && fresh.walletBalance !== me.walletBalance) setUser(fresh);
  }, [fresh, me, setUser]);

  const save = async () => {
    setBusy(true);
    try {
      const { data } = await api.patch('/auth/me', { name, vehicleNumber, vehicleType });
      setUser(data);
      toast.success('Profile updated');
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const doLogout = () => {
    api.post('/auth/logout').catch(() => {});
    disconnectSocket();
    logout();
    qc.clear();
    navigate('/');
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-4">
        <Card className="p-5 md:p-6">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 place-items-center rounded-card bg-accent font-display text-2xl font-bold text-black">{me?.name?.[0]?.toUpperCase() || 'U'}</div>
            <div className="min-w-0 flex-1">
              <p className="eyebrow text-accent">Your profile</p>
              <h1 className="truncate font-display text-[28px] font-bold tracking-[-0.03em]">{me?.name}</h1>
              <p className="text-[13px] text-ink-2">+91 {me?.phone} · {t('role')}: <span className="capitalize font-bold text-black">{me?.role}</span></p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(me?.badges?.length ? me.badges : ['Phone Verified']).map((badge) => <span key={badge} className="chip border-accent bg-tint py-0.5 text-black"><BadgeCheck size={11} aria-hidden="true" /> {badge}</span>)}
              </div>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-line-soft p-3"><p className="text-[10px] font-bold text-ink-2">Rating</p><p className="mt-1 font-display text-xl font-bold"><Star size={13} className="mr-1 inline fill-accent text-accent" aria-hidden="true" />{me?.rating?.toFixed(1) || '5.0'}</p></div>
            <div className="rounded-xl border border-line-soft p-3"><p className="text-[10px] font-bold text-ink-2">Reviews</p><p className="mt-1 font-display text-xl font-bold">{me?.reviewCount || 0}</p></div>
            <div className="rounded-xl border border-line-soft p-3"><p className="text-[10px] font-bold text-ink-2">{t('wallet')}</p><CountUp value={fresh?.walletBalance ?? me?.walletBalance ?? 0} className="mt-1 font-display text-xl font-bold" /></div>
          </div>
        </Card>

        <Card className="p-5 md:p-6">
          <p className="mb-4 flex items-center gap-2 font-display font-bold"><UserRound size={17} className="text-accent" aria-hidden="true" /> Vehicle details</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="profile-name">{t('fullName')}</label><Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className="label" htmlFor="profile-vehicle">{t('vehicleNumber')}</label><Input id="profile-vehicle" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())} placeholder="KA01AB1234" /></div>
            <div><label className="label" htmlFor="profile-type">{t('vehicleType')}</label><Select id="profile-type" value={vehicleType} onChange={(e) => setVehicleType(e.target.value as VehicleType)}>
              {['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'].map((vehicle) => <option key={vehicle} value={vehicle}>{vehicle[0].toUpperCase() + vehicle.slice(1)}</option>)}
            </Select></div>
          </div>
          <Button className="mt-4" onClick={save} disabled={busy} loading={busy}>{t('save')}</Button>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="cursor-pointer p-5 transition-colors hover:border-black" onClick={() => navigate('/app/earnings')}>
            <div className="flex items-center gap-3"><Wallet className="text-accent" size={20} aria-hidden="true" /><div><p className="font-display text-[13px] font-bold">{t('wallet')}</p><p className="mt-0.5 text-[11px] text-ink-2">{INR(fresh?.walletBalance ?? me?.walletBalance ?? 0)} available</p></div></div>
          </Card>
          <Card className="cursor-pointer p-5 transition-colors hover:border-black" onClick={() => navigate('/app/payments')}>
            <div className="flex items-center gap-3"><CreditCard className="text-accent" size={20} aria-hidden="true" /><div><p className="font-display text-[13px] font-bold">Payment history</p><p className="mt-0.5 text-[11px] text-ink-2">UPI orders and reconciliation status</p></div></div>
          </Card>
          <Card className="cursor-pointer p-5 transition-colors hover:border-black" onClick={() => navigate('/app/list')}>
            <div className="flex items-center gap-3"><Building2 className="text-accent" size={20} aria-hidden="true" /><div><p className="font-display text-[13px] font-bold">{t('listMySpot')}</p><p className="mt-0.5 text-[11px] text-ink-2">Manage spots and schedules</p></div></div>
          </Card>
          <Card className="cursor-pointer p-5 transition-colors hover:border-black" onClick={() => navigate('/guard')}>
            <div className="flex items-center gap-3"><Shield className="text-accent" size={20} aria-hidden="true" /><div><p className="font-display text-[13px] font-bold">{t('guardConsole')}</p><p className="mt-0.5 text-[11px] text-ink-2">QR + OTP gate verification</p></div></div>
          </Card>
          {me?.role === 'admin' && (
            <Card className="cursor-pointer p-5 transition-colors hover:border-black" onClick={() => navigate('/admin')}>
              <div className="flex items-center gap-3"><Car className="text-accent" size={20} aria-hidden="true" /><div><p className="font-display text-[13px] font-bold">{t('adminDashboard')}</p><p className="mt-0.5 text-[11px] text-ink-2">Approvals, disputes, revenue</p></div></div>
            </Card>
          )}
        </div>

        <Card className="p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 font-display font-bold"><Bookmark size={17} className="text-accent" aria-hidden="true" /> Saved</p>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-2">Search alerts</p>
              {(savedSearchesQ.data?.searches || []).length === 0 && <p className="mt-2 text-[11px] text-ink-2">No saved searches yet.</p>}
              <div className="mt-2 space-y-2">
                {(savedSearchesQ.data?.searches || []).slice(0, 5).map((search: any) => (
                  <div key={search._id} className="flex items-center justify-between gap-2 rounded-xl border border-line-soft p-2.5">
                    <div className="min-w-0"><p className="truncate text-[12px] font-bold">{search.label}</p><p className="truncate text-[10px] text-ink-2">{[search.filters?.q, search.filters?.city].filter(Boolean).join(' · ') || 'All parking'}</p></div>
                    <button aria-label="Delete saved search" onClick={async () => { await api.delete(`/saved-searches/${search._id}`); qc.invalidateQueries({ queryKey: ['saved-searches'] }); }} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-canvas hover:text-black"><X size={14} /></button>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-2">Favorite spots</p>
              {(favoritesQ.data?.spots || []).length === 0 && <p className="mt-2 text-[11px] text-ink-2">Save a spot to see it here.</p>}
              <div className="mt-2 space-y-2">
                {(favoritesQ.data?.spots || []).slice(0, 5).map((spot: any) => (
                  <div key={spot._id} className="flex items-center justify-between gap-2 rounded-xl border border-line-soft p-2.5">
                    <button onClick={() => navigate(`/app/spot/${spot._id}`)} className="min-w-0 text-left"><p className="truncate text-[12px] font-bold">{spot.title}</p><p className="truncate text-[10px] text-ink-2">{spot.locality || spot.city} · {INR(spot.pricePerHour)}/hr</p></button>
                    <button aria-label="Remove favorite" onClick={async () => { await api.delete(`/favorites/${spot._id}`); qc.invalidateQueries({ queryKey: ['favorites'] }); }} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-canvas hover:text-black"><Heart size={14} className="fill-accent text-accent" /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5 md:p-6">
          <p className="mb-4 font-display font-bold">{t('settings')}</p>
          <div className="space-y-3">
            <PushOptIn />
            <Button variant="danger" className="w-full" onClick={doLogout}><LogOut size={16} aria-hidden="true" /> {t('logout')}</Button>
          </div>
        </Card>
      </div>
    </PageTransition>
  );
}
