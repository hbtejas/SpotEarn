import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, CheckCircle2, IndianRupee, MapPin, Search, ShieldAlert, Users2, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { INR, timeLabel, dateLabel } from '../lib/format';
import { CountUp, PageTransition, StatusBadge } from '../components/common';
import { SpotMap } from '../components/maps';
import { Button, Card, Input, Select, Spinner, Tabs } from '../components/ui';
import { Logo } from '../components/layout';
import type { Spot } from '../lib/types';

export default function AdminPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const [tab, setTab] = useState('overview');
  const [userQuery, setUserQuery] = useState('');
  const [spotQuery, setSpotQuery] = useState('');
  const [spotStatus, setSpotStatus] = useState('pending');
  const [refundAmount, setRefundAmount] = useState<Record<string, string>>({});
  const [adminNote, setAdminNote] = useState<Record<string, string>>({});
  const [payoutUtr, setPayoutUtr] = useState<Record<string, string>>({});

  const authConfigQ = useQuery({ queryKey: ['admin-auth-config'], queryFn: async () => (await api.get('/admin/auth/config')).data, retry: false });
  const oidcMode = authConfigQ.data?.mode === 'oidc';
  const adminSessionQ = useQuery({ queryKey: ['admin-auth-session'], queryFn: async () => (await api.get('/admin/auth/session')).data, enabled: oidcMode, retry: false });
  const effectiveRole = me?.role || adminSessionQ.data?.user?.role || '';
  const isAdmin = ['admin', 'support', 'finance'].includes(effectiveRole);
  const canManagePayouts = ['admin', 'finance'].includes(effectiveRole);
  const statsQ = useQuery({ queryKey: ['admin-stats'], queryFn: async () => (await api.get('/admin/stats')).data, enabled: isAdmin, refetchInterval: 30000 });
  const spotsQ = useQuery({ queryKey: ['admin-spots', spotStatus, spotQuery], queryFn: async () => (await api.get('/admin/spots', { params: { status: spotStatus, ...(spotQuery ? { q: spotQuery } : {}) } })).data, enabled: isAdmin && tab === 'spots' });
  const disputesQ = useQuery({ queryKey: ['admin-disputes'], queryFn: async () => (await api.get('/admin/disputes')).data, enabled: isAdmin && tab === 'disputes' });
  const usersQ = useQuery({ queryKey: ['admin-users', userQuery], queryFn: async () => (await api.get('/admin/users', { params: userQuery ? { q: userQuery } : {} })).data, enabled: isAdmin && tab === 'users' });
  const liveQ = useQuery({ queryKey: ['admin-live'], queryFn: async () => (await api.get('/admin/bookings/live')).data, enabled: isAdmin && tab === 'overview', refetchInterval: 15000 });
  const payoutsQ = useQuery({ queryKey: ['admin-payouts'], queryFn: async () => (await api.get('/admin/payouts')).data, enabled: canManagePayouts && tab === 'payouts' });
  const reconciliationQ = useQuery({ queryKey: ['admin-reconciliation'], queryFn: async () => (await api.get('/admin/finance/reconciliation')).data, enabled: canManagePayouts && tab === 'payouts' });
  const riskQ = useQuery({ queryKey: ['admin-risk'], queryFn: async () => (await api.get('/admin/finance/risk')).data, enabled: canManagePayouts && tab === 'payouts' });

  if (!me && !oidcMode) return <Navigate to="/auth" replace />;
  if (!isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <Card className="max-w-sm p-6 text-center">
          <ShieldAlert size={32} className="mx-auto text-accent" aria-hidden="true" />
          <p className="mt-3 font-display text-xl font-bold">Admin access required</p>
          <p className="mt-2 text-[13px] text-ink-2">{oidcMode ? 'Sign in with your company admin account and MFA.' : 'Log in with the demo admin 9000000000 / OTP 123456.'}</p>
          {oidcMode
            ? <Button className="mt-4" onClick={() => { window.location.href = '/api/admin/auth/login'; }}>Sign in with SSO</Button>
            : <Link to="/auth"><Button className="mt-4">Go to login</Button></Link>}
        </Card>
      </div>
    );
  }

  const approve = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await api.patch(`/admin/spots/${id}/approve`, { status });
      toast.success(`Spot ${status}`);
      qc.invalidateQueries({ queryKey: ['admin-spots'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    } catch (err) { toast.error(getErrorMessage(err)); }
  };
  const resolveDispute = async (id: string, status: 'resolved' | 'rejected') => {
    try {
      await api.patch(`/admin/disputes/${id}`, { status, refundAmount: Number(refundAmount[id] || 0), adminNote: adminNote[id] || '' });
      toast.success(`Dispute ${status}`);
      qc.invalidateQueries({ queryKey: ['admin-disputes'] });
    } catch (err) { toast.error(getErrorMessage(err)); }
  };
  const blockUser = async (id: string, blocked: boolean) => {
    try {
      await api.patch(`/admin/users/${id}/block`, { blocked });
      toast.success(blocked ? 'User blocked' : 'User unblocked');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err) { toast.error(getErrorMessage(err)); }
  };
  const transitionPayout = async (id: string, action: 'approve' | 'paid' | 'reject') => {
    try {
      const body = action === 'paid' ? { utr: payoutUtr[id] || '' } : action === 'reject' ? { reason: 'Rejected by admin' } : {};
      await api.patch(`/admin/payouts/${id}/${action}`, body);
      toast.success(`Payout ${action === 'paid' ? 'marked paid' : action === 'reject' ? 'rejected' : 'approved'}`);
      qc.invalidateQueries({ queryKey: ['admin-payouts'] });
    } catch (err) { toast.error(getErrorMessage(err)); }
  };

  const s = statsQ.data;
  const liveSpots: Spot[] = (liveQ.data?.bookings || []).map((b: any) => b.spotId).filter((sp: any) => sp?.lat && sp?.lng);

  return (
    <PageTransition>
      <div id="main-content" className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 pb-16 md:px-10 md:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Logo />
          <Link to="/app/search"><Button variant="secondary" size="sm">Back to app</Button></Link>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow text-accent">Operations</p>
            <h1 className="section-title mt-2">{t('adminDashboard')}</h1>
          </div>
        </div>

        <Tabs
          tabs={[
            { id: 'overview', label: 'Overview' }, { id: 'spots', label: `Approvals${s ? ` (${s.pendingApprovals})` : ''}` },
            { id: 'disputes', label: `Disputes${s ? ` (${s.disputes})` : ''}` }, { id: 'users', label: 'Users' },
            ...(canManagePayouts ? [{ id: 'payouts', label: 'Payouts' }] : []),
          ]}
          active={tab}
          onChange={setTab}
        />

        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card className="p-4"><p className="flex items-center gap-1 text-[10px] font-bold text-ink-2"><Users2 size={13} aria-hidden="true" /> {t('totalUsers')}</p><p className="mt-2 font-display text-[28px] font-bold leading-none">{s?.totalUsers ?? '—'}</p></Card>
              <Card className="p-4"><p className="text-[10px] font-bold text-ink-2">{t('totalSpots')}</p><p className="mt-2 font-display text-[28px] font-bold leading-none">{s?.totalSpots ?? '—'}</p></Card>
              <Card className="p-4"><p className="text-[10px] font-bold text-ink-2">{t('liveBookings')}</p><p className="mt-2 font-display text-[28px] font-bold leading-none">{s?.liveBookings ?? '—'}</p></Card>
              <Card className="border-accent bg-tint p-4"><p className="flex items-center gap-1 text-[10px] font-bold text-ink-2"><IndianRupee size={13} aria-hidden="true" /> {t('todayRevenue')}</p><CountUp value={s?.todayRevenue || 0} className="mt-2 font-display text-[28px] font-bold leading-none text-black" /></Card>
            </div>
            {liveQ.isLoading && <div className="flex justify-center py-10"><Spinner /></div>}
            {liveSpots.length > 0 && <Card className="p-4"><p className="mb-3 font-display text-lg font-bold">Live bookings map</p><SpotMap spots={liveSpots} height="300px" /></Card>}
            <Card className="p-5 md:p-6">
              <p className="font-display text-lg font-bold">Recent bookings</p>
              <div className="mt-4 space-y-2">
                {(s?.recentBookings || []).map((booking: any) => (
                  <div key={booking._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft px-4 py-3 text-[13px]">
                    <div><p className="font-bold">{booking.spotId?.title || 'Spot'}</p><p className="mt-0.5 text-[11px] text-ink-2">{booking.driverId?.name} → {booking.hostId?.name} · {dateLabel(booking.startTime)}</p></div>
                    <div className="flex items-center gap-3"><p className="font-display font-bold">{INR(booking.totalAmount)}</p><StatusBadge status={booking.status} /></div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {tab === 'spots' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
                <Input value={spotQuery} onChange={(e) => setSpotQuery(e.target.value)} placeholder="Search spots by title…" className="pl-11" aria-label="Search spots by title" />
              </div>
              <Select value={spotStatus} onChange={(e) => setSpotStatus(e.target.value)} className="w-36 py-2 text-sm" aria-label="Filter spots by status">
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="all">All</option>
              </Select>
            </div>
            {spotsQ.isLoading && <div className="flex justify-center py-10"><Spinner /></div>}
            {(spotsQ.data?.spots || []).length === 0 && !spotsQ.isLoading && <Card className="p-6 text-center text-sm text-muted">No spots match this filter.</Card>}
            {(spotsQ.data?.spots || []).map((sp: any) => (
              <Card key={sp._id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="h-16 w-full shrink-0 overflow-hidden rounded-xl bg-panel2 sm:w-24">{sp.photos?.[0] && <img src={sp.photos[0]} alt="" className="h-full w-full object-cover" />}</div>
                <div className="flex-1">
                  <p className="font-semibold">{sp.title}</p>
                  <p className="text-xs text-muted">{sp.address} · {INR(sp.pricePerHour)}/hr · Host {sp.host?.name || sp.hostId?.name}</p>
                  <span className={`mt-1 inline-flex rounded-2xl border px-2.5 py-1 font-display text-[10px] font-bold ${sp.status === 'approved' ? 'border-accent bg-accent text-black' : sp.status === 'pending' ? 'border-accent bg-tint text-black' : 'border-black border-dashed text-black'}`}>{sp.status}</span>
                </div>
                <div className="flex gap-2">
                  {sp.status !== 'approved' && <Button size="sm" variant="secondary" className="border-accent bg-tint" onClick={() => approve(sp._id, 'approved')}><CheckCircle2 size={14} aria-hidden="true" /> {t('approve')}</Button>}
                  {sp.status !== 'rejected' && <Button size="sm" variant="danger" onClick={() => approve(sp._id, 'rejected')}><XCircle size={14} aria-hidden="true" /> {t('reject')}</Button>}
                </div>
              </Card>
            ))}
          </div>
        )}

        {tab === 'disputes' && (
          <div className="space-y-3">
            {disputesQ.isLoading && <div className="flex justify-center py-10"><Spinner /></div>}
            {(disputesQ.data?.disputes || []).length === 0 && !disputesQ.isLoading && <Card className="p-6 text-center text-sm text-muted">No disputes.</Card>}
            {(disputesQ.data?.disputes || []).map((d: any) => (
              <Card key={d._id} className="p-4">
                <div className="flex items-center justify-between">
                  <p className="font-semibold capitalize">{d.reason}</p>
                  <span className={`rounded-2xl border px-2.5 py-1 font-display text-[10px] font-bold ${d.status === 'open' ? 'border-black bg-black text-on-dark' : 'border-accent bg-tint text-black'}`}>{d.status}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{d.description || 'No description'}</p>
                <p className="mt-1 text-xs text-ink-2">Raised by {d.raisedBy?.name || 'user'} · {d.bookingId?._id ? `Booking ${d.bookingId._id.slice(-6)}` : ''}</p>
                {d.status === 'open' && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[120px_1fr_auto_auto]">
                    <Input type="number" aria-label="Refund amount" placeholder="Refund ₹" value={refundAmount[d._id] || ''} onChange={(e) => setRefundAmount((r) => ({ ...r, [d._id]: e.target.value }))} />
                    <Input aria-label="Admin note" placeholder="Admin note" value={adminNote[d._id] || ''} onChange={(e) => setAdminNote((a) => ({ ...a, [d._id]: e.target.value }))} />
                    <Button size="sm" variant="secondary" className="border-accent bg-tint" onClick={() => resolveDispute(d._id, 'resolved')}><CheckCircle2 size={14} aria-hidden="true" /> {t('resolve')}</Button>
                    <Button size="sm" variant="danger" onClick={() => resolveDispute(d._id, 'rejected')}><XCircle size={14} aria-hidden="true" /> {t('reject')}</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        {tab === 'payouts' && canManagePayouts && (
          <div className="space-y-3">
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div><p className="font-display text-[13px] font-bold">Financial reconciliation</p><p className="mt-1 text-[11px] text-ink-2">Pending payments, duplicate UTR/escrow, ledger and booking mismatches, negative wallets.</p></div>
                <span className={`rounded-2xl border px-2.5 py-1 font-display text-[10px] font-bold ${reconciliationQ.data?.ok ? 'border-accent bg-tint text-black' : 'border-red-300 bg-red-50 text-red-800'}`}>{reconciliationQ.data?.ok ? 'Clear' : 'Review'}</span>
              </div>
              {reconciliationQ.data && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {Object.entries(reconciliationQ.data.checks || {}).map(([key, value]) => (
                    <div key={key} className="rounded-xl border border-line-soft p-2.5"><p className="text-[9px] font-bold uppercase tracking-[0.08em] text-ink-2">{key.replace(/([A-Z])/g, ' $1')}</p><p className={`mt-1 font-display text-lg font-bold ${Number(value) ? 'text-red-700' : ''}`}>{String(value)}</p></div>
                  ))}
                </div>
              )}
            </Card>
            {riskQ.data && (
              <Card className="p-4">
                <p className="font-display text-[13px] font-bold">Risk signals</p>
                <p className="mt-1 text-[11px] text-ink-2">Explainable signals for human review, not automatic blocking.</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {Object.entries(riskQ.data.checks || {}).map(([key, value]) => (
                    <div key={key} className="rounded-xl border border-line-soft p-2.5"><p className="text-[9px] font-bold uppercase tracking-[0.08em] text-ink-2">{key.replace(/([A-Z])/g, ' $1')}</p><p className={`mt-1 font-display text-lg font-bold ${Number(value) ? 'text-red-700' : ''}`}>{String(value)}</p></div>
                  ))}
                </div>
                {(riskQ.data.frequentCancellations || []).length > 0 && (
                  <div className="mt-3"><p className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-2">Frequent cancellations</p>{riskQ.data.frequentCancellations.map((item: any) => <p key={String(item._id)} className="mt-1 text-[11px]">{item.name || item.phone || String(item._id)} · {item.count} cancellations</p>)}</div>
                )}
                {(riskQ.data.refundHeavyUsers || []).length > 0 && (
                  <div className="mt-3"><p className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-2">Refund-heavy accounts</p>{riskQ.data.refundHeavyUsers.map((item: any) => <p key={String(item._id)} className="mt-1 text-[11px]">{item.name || item.phone || String(item._id)} · {item.count} refunds · {INR(item.amountPaise / 100)}</p>)}</div>
                )}
              </Card>
            )}
            {payoutsQ.isLoading && <div className="flex justify-center py-10"><Spinner /></div>}
            {(payoutsQ.data?.payouts || []).length === 0 && !payoutsQ.isLoading && <Card className="p-6 text-center text-sm text-muted">No payout requests.</Card>}
            {(payoutsQ.data?.payouts || []).map((p: any) => (
              <Card key={p._id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display font-bold">{p.hostId?.name || 'Host'} · {INR(p.amount)}</p>
                    <p className="mt-1 text-[11px] text-ink-2">{p.upiId} · {p.provider || 'manual'} {p.utr ? `· UTR ${p.utr}` : ''}</p>
                    {p.failureReason && <p className="mt-1 text-[11px] text-red-700">{p.failureReason}</p>}
                  </div>
                  <span className={`rounded-2xl border px-2.5 py-1 font-display text-[10px] font-bold ${['paid'].includes(p.status) ? 'border-accent bg-tint text-black' : ['rejected', 'failed'].includes(p.status) ? 'border-red-300 bg-red-50 text-red-800' : 'border-black bg-black text-on-dark'}`}>{p.status}</span>
                </div>
                {['requested', 'approved', 'processing'].includes(p.status) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {p.status === 'requested' && <Button size="sm" variant="secondary" className="border-accent bg-tint" onClick={() => transitionPayout(p._id, 'approve')}><CheckCircle2 size={14} aria-hidden="true" /> Approve</Button>}
                    {['approved', 'processing'].includes(p.status) && (
                      <>
                        <Input aria-label="Payout UTR" placeholder="UTR" value={payoutUtr[p._id] || ''} onChange={(e) => setPayoutUtr((value) => ({ ...value, [p._id]: e.target.value }))} className="max-w-[180px]" />
                        <Button size="sm" onClick={() => transitionPayout(p._id, 'paid')} disabled={!payoutUtr[p._id]}><CheckCircle2 size={14} aria-hidden="true" /> Mark paid</Button>
                      </>
                    )}
                    <Button size="sm" variant="danger" onClick={() => transitionPayout(p._id, 'reject')}><XCircle size={14} aria-hidden="true" /> Reject</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        {tab === 'users' && (          <div className="space-y-3">
            <div className="relative">
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
              <Input value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search by name or phone…" className="pl-11" aria-label="Search users by name or phone" />
            </div>
            {usersQ.isLoading && <div className="flex justify-center py-10"><Spinner /></div>}
            {(usersQ.data?.users || []).map((u: any) => (
              <Card key={u._id} className="flex items-center justify-between p-4">
                <div>
                  <p className="font-bold">{u.name} {u.blocked && <span className="text-[11px] font-bold">(blocked)</span>}</p>
                  <p className="text-[11px] text-ink-2">+91 {u.phone} · {u.role} · {u.rating?.toFixed(1)}★ · Wallet {INR(u.walletBalance)}</p>
                </div>
                <Button size="sm" variant={u.blocked ? 'secondary' : 'danger'} onClick={() => blockUser(u._id, !u.blocked)}>
                  {u.blocked ? <><CheckCircle2 size={14} aria-hidden="true" /> {t('unblock')}</> : <><Ban size={14} aria-hidden="true" /> {t('block')}</>}
                </Button>
              </Card>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
