import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Clock, Copy, MapPin, MessageCircle, Navigation, Plus, ReceiptText, ShieldAlert, Star, StopCircle, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../store/auth';
import { connectSocket, getSocket, useSocketEvent } from '../lib/socket';
import { INR, dateLabel, durationLabel, timeLabel } from '../lib/format';
import { PageTransition, StatusBadge } from '../components/common';
import { Button, Card, EmptyState, Modal, Select, Spinner, Textarea } from '../components/ui';
import type { Booking, Spot, User } from '../lib/types';

function idOf(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'string') return v;
  return (v as any)._id || '';
}

export default function BookingDetailPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const token = useAuth((s) => s.token);
  const [now, setNow] = useState(Date.now());
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reason, setReason] = useState('gateDenied');
  const [description, setDescription] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['booking', id],
    queryFn: async () => (await api.get(`/bookings/${id}`)).data,
    enabled: !!id,
  });
  const booking: Booking | undefined = data?.booking;

  useEffect(() => { const int = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(int); }, []);
  useEffect(() => {
    if (!token) return;
    connectSocket(token);
    const s = getSocket();
    s?.emit('join-booking', id);
  }, [id, token]);

  useSocketEvent<any>('booking_status', (b) => { if (String(b?._id) === id) qc.setQueryData(['booking', id], { booking: b }); });
  useSocketEvent<any>('booking_extended', (b) => { if (String(b?._id) === id) qc.setQueryData(['booking', id], { booking: b }); });
  useSocketEvent<any>('booking_cancelled', (b) => { if (String(b?._id) === id) qc.invalidateQueries({ queryKey: ['booking', id] }); });

  if (isLoading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;
  if (!booking) return <EmptyState title="Booking not found" action={<Button onClick={() => navigate('/app/bookings')}>My bookings</Button>} />;

  const spot = typeof booking.spotId === 'object' ? (booking.spotId as Spot) : undefined;
  const driver = typeof booking.driverId === 'object' ? (booking.driverId as User) : undefined;
  const host = typeof booking.hostId === 'object' ? (booking.hostId as User & { phone?: string }) : undefined;
  const isHost = idOf(booking.hostId) === me?._id;
  const isDriver = idOf(booking.driverId) === me?._id;
  const minsLeft = Math.max(0, Math.round((new Date(booking.endTime).getTime() - now) / 60000));
  const canManage = ['confirmed', 'checkedIn'].includes(booking.status);

  const act = async (fn: () => Promise<any>, success: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      qc.invalidateQueries({ queryKey: ['booking', id] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const extend = (minutes: 30 | 60) => act(() => api.post(`/bookings/${id}/extend`, { minutes }), `Extended by ${minutes} minutes`);
  const checkin = () => act(() => api.post(`/bookings/${id}/checkin`, { otp: booking.gateOtp }), 'Checked in');
  const checkout = () => {
    if (!window.confirm('Check out now? Any overstay will be charged.')) return;
    act(() => api.post(`/bookings/${id}/checkout`, {}), 'Checked out. Host earnings released.');
  };
  const cancel = () => {
    if (!window.confirm('Cancel this booking? Refund depends on time to start.')) return;
    act(() => api.post(`/bookings/${id}/cancel`, { reason: 'user cancelled' }), 'Booking cancelled');
  };
  const openReceipt = async () => {
    try {
      const response = await api.get(`/bookings/${id}/receipt`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([response.data], { type: 'text/html' }));
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  const hostEarly = () => {    if (!window.confirm('Ask the driver to vacate within 30 minutes?')) return;
    act(() => api.post(`/bookings/${id}/host-early-return`), 'Driver notified');
  };
  const submitDispute = async () => {
    setBusy(true);
    try {
      await api.post('/disputes', { bookingId: id, reason, description });
      toast.success('Dispute submitted. Admin will review.');
      setDisputeOpen(false);
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };
  const submitReview = async () => {
    setBusy(true);
    try {
      await api.post(`/bookings/${id}/review`, { rating, comment });
      toast.success('Thanks for your review!');
      setReviewOpen(false);
      qc.invalidateQueries({ queryKey: ['booking', id] });
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };
  const copyOtp = async () => { try { await navigator.clipboard.writeText(booking.gateOtp || ''); toast.success('OTP copied'); } catch { toast.error('Copy failed'); } };

  return (
    <PageTransition>
      <div className="mb-5"><button onClick={() => navigate('/app/bookings')} className="flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('bookings')}</button></div>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card className="p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2"><h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.03em] md:text-[36px]">{spot?.title || 'Parking pass'}</h1><StatusBadge status={booking.status} /></div>
                <p className="mt-2 flex items-center gap-1.5 text-[15px] text-ink-2"><MapPin size={14} aria-hidden="true" /> {spot?.address}</p>
                <p className="mt-1 text-[11px] text-ink-2">Slot {spot?.slotNo || '—'} · {spot?.buildingName}</p>
              </div>
              <div className="text-right"><p className="font-display text-3xl font-bold tracking-[-0.04em]">{INR(booking.totalAmount)}</p><p className="text-[11px] text-ink-2">Total paid</p></div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <div className="rounded-xl border border-line-soft bg-surface p-3"><p className="text-ink-2">Date</p><p className="mt-1 font-bold">{dateLabel(booking.startTime)}</p></div>
              <div className="rounded-xl border border-line-soft bg-surface p-3"><p className="text-ink-2">Time</p><p className="mt-1 font-bold">{timeLabel(booking.startTime)} – {timeLabel(booking.endTime)}</p></div>
              <div className="rounded-xl border border-line-soft bg-surface p-3"><p className="text-ink-2">Type</p><p className="mt-1 font-bold capitalize">{booking.type}{booking.type === 'monthly' ? ` · auto-renew ${booking.autoRenew ? 'on' : 'off'}` : ''}</p></div>
              <div className="rounded-xl border border-line-soft bg-surface p-3"><p className="text-ink-2">{t('endsIn')}</p><p className="mt-1 font-bold">{minsLeft > 0 ? durationLabel(minsLeft) : 'Over'}</p></div>
            </div>
            <div className="mt-5 flex items-center gap-0" aria-label="Booking progress">
              {['Booked', 'Checked in', 'Completed'].map((step, index) => {
                const current = booking.status === 'checkedOut' ? 3 : booking.status === 'checkedIn' ? 2 : booking.status === 'confirmed' ? 1 : 0;
                const done = index < current;
                return (
                  <div key={step} className="flex flex-1 items-center gap-2">
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-2xl border font-display text-[10px] font-bold ${done ? 'border-accent bg-accent text-black' : 'border-line bg-surface text-ink-2'}`}>{done ? <CheckCircle2 size={12} aria-hidden="true" /> : index + 1}</span>
                    <span className={`hidden text-[10px] font-bold sm:block ${done ? 'text-black' : 'text-ink-2'}`}>{step}</span>
                    {index < 2 && <span className={`h-px flex-1 ${done ? 'bg-accent' : 'bg-line'}`} aria-hidden="true" />}
                  </div>
                );
              })}
            </div>
            {booking.status === 'checkedIn' && (
              <div role="status" aria-live="polite" className="mt-5 flex items-center gap-2 rounded-xl border border-accent bg-accent p-3 text-[13px] font-bold text-black">
                <CheckCircle2 size={18} aria-hidden="true" /> {t('verifiedEntry')} · Checked in at {booking.checkedInAt ? timeLabel(booking.checkedInAt) : 'gate'}
              </div>
            )}
            {booking.hostEarlyReturnAt && <div className="mt-3 rounded-xl border border-black bg-canvas p-3 text-[11px] font-bold">Host requested early return. Please vacate within 30 minutes.</div>}
            {(booking.overstayAmount || 0) > 0 && <div className="mt-3 rounded-xl border border-black border-dashed bg-canvas p-3 text-[11px] font-bold">Overstay charge: {INR(booking.overstayAmount || 0)}</div>}
          </Card>

          <Card className="cred-invert overflow-hidden p-0">
            <div className="grid sm:grid-cols-2">
              <div className="p-5 text-center">
                <p className="text-[11px] font-bold text-on-dark">Entry pass</p>
                <div className="mx-auto mt-4 w-fit rounded-2xl bg-on-dark p-3" role="img" aria-label="QR entry pass">
                  <QRCodeSVG value={booking.qrToken || booking._id} size={168} bgColor="#FFFFFF" fgColor="#000000" aria-hidden="true" />
                </div>
                <p className="mt-4 text-[10px] text-on-dark/60">{t('showAtGate')}</p>
              </div>
              <div className="border-t border-on-dark/20 p-5 sm:border-l sm:border-t-0">
                <p className="text-center text-[11px] font-bold text-on-dark sm:text-left">{t('gateOtp')}</p>
                <div className="mt-4 flex items-center justify-center gap-2 sm:justify-start">
                  {String(booking.gateOtp || '----').split('').map((digit, index) => <span key={index} className="grid h-14 w-12 place-items-center rounded-xl border border-on-dark/30 font-display text-2xl font-bold text-on-dark">{digit}</span>)}
                </div>
                <button onClick={copyOtp} className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-on-dark/40 px-4 text-[12px] font-bold text-on-dark hover:bg-on-dark hover:text-black">
                  <Copy size={14} aria-hidden="true" /> Copy OTP
                </button>
                <p className="mt-3 text-[10px] leading-4 text-on-dark/60">The guard console works without login. OTP is the offline fallback.</p>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${spot?.lat},${spot?.lng}`, '_blank')}><Navigation size={15} aria-hidden="true" /> {t('navigate')}</Button>
              <Button variant="secondary" size="sm" onClick={openReceipt}><ReceiptText size={15} aria-hidden="true" /> Receipt</Button>
              {isDriver && booking.status === 'confirmed' && <Button size="sm" onClick={checkin} disabled={busy}><CheckCircle2 size={15} aria-hidden="true" /> Check in</Button>}
              {canManage && <Button variant="secondary" size="sm" onClick={() => extend(30)} disabled={busy}><Plus size={15} aria-hidden="true" /> {t('extend30')}</Button>}
              {canManage && <Button variant="secondary" size="sm" onClick={() => extend(60)} disabled={busy}><Plus size={15} aria-hidden="true" /> {t('extend60')}</Button>}
              {canManage && <Button variant="danger" size="sm" onClick={checkout} disabled={busy}><StopCircle size={15} aria-hidden="true" /> {t('earlyCheckout')}</Button>}
              {canManage && <Button variant="secondary" size="sm" onClick={() => navigate(`/app/chat/${id}`)}><MessageCircle size={15} aria-hidden="true" /> {t('chat')}</Button>}
              {isHost && canManage && <Button variant="secondary" size="sm" onClick={hostEarly} disabled={busy}><Clock size={15} aria-hidden="true" /> I am returning early</Button>}
              {['confirmed', 'hold'].includes(booking.status) && (isDriver || isHost) && <Button variant="danger" size="sm" onClick={cancel} disabled={busy}><XCircle size={15} aria-hidden="true" /> {t('cancelBooking')}</Button>}
              <Button variant="secondary" size="sm" onClick={() => setDisputeOpen(true)}><ShieldAlert size={15} aria-hidden="true" /> {t('dispute')}</Button>
              {booking.status === 'checkedOut' && <Button size="sm" onClick={() => setReviewOpen(true)}><Star size={15} aria-hidden="true" /> {t('review')}</Button>}
            </div>
            <div className="mt-5 grid gap-4 border-t border-line pt-4 text-[13px] sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-bold text-ink-2">Host</p>
                <p className="mt-1 font-bold">{host?.name}{isDriver && host?.phone ? ` · +91 ${host.phone}` : ''}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-ink-2">Driver</p>
                <p className="mt-1 font-bold">{driver?.name}{isHost && driver?.phone ? ` · +91 ${driver.phone}` : ''}</p>
              </div>
            </div>
            {(booking.refundAmount || 0) > 0 && <p className="mt-4 rounded-xl border border-accent bg-tint px-3 py-2 text-[11px] font-bold">Refund credited: {INR(booking.refundAmount)}</p>}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="eyebrow text-ink-2">Price breakdown</p>
            <div className="mt-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-3"><span className="text-ink-2">Base</span><span>{INR(booking.baseAmount)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-ink-2">Platform fee</span><span>{INR(booking.commission, { decimals: true })}</span></div>
              <div className="flex justify-between gap-3"><span className="text-ink-2">GST</span><span>{INR(booking.gst, { decimals: true })}</span></div>
              <div className="flex justify-between gap-3 border-t border-line pt-3 font-display text-base font-bold"><span>Total</span><span>{INR(booking.totalAmount, { decimals: true })}</span></div>
              <div className="flex justify-between gap-3 text-[11px]"><span className="text-ink-2">Host keeps</span><span className="font-bold">{INR(booking.hostEarning)}</span></div>
            </div>
          </Card>
          <Card className="p-5">
            <p className="eyebrow text-ink-2">{t('gateEntry')}</p>
            <p className="mt-3 text-[13px] leading-6 text-ink-2">{spot?.gateInstructions || 'Show the QR pass at the gate and share the OTP with security.'}</p>
            <div className="mt-3 rounded-xl border border-line-soft p-3 text-[11px] text-ink-2">{spot?.societyRules?.[0] || 'Follow building security instructions.'}</div>
            {booking.checkInPhoto && <img src={booking.checkInPhoto} alt="Check-in proof" className="mt-3 h-24 w-full rounded-xl object-cover" />}
          </Card>
          {booking.status === 'hold' && <Card className="p-4"><Button className="w-full" variant="secondary" onClick={() => navigate(`/app/book/${spot?._id || booking.spotId}`)}>Resume payment</Button></Card>}
          <Card className="p-4 text-center text-[11px] text-ink-2">
            <p>Need help? <button onClick={() => navigate(`/app/chat/${id}`)} className="font-bold text-black underline decoration-accent decoration-2 underline-offset-4">Chat with the {isHost ? 'driver' : 'host'}</button></p>
          </Card>
        </div>
      </div>

      <Modal open={disputeOpen} onClose={() => setDisputeOpen(false)} title="Raise a dispute">
        <div className="space-y-3">
          <div><label className="label">Reason</label><Select aria-label="Dispute reason" value={reason} onChange={(e) => setReason(e.target.value)}><option value="overstay">Overstay</option><option value="wrongSpot">Wrong spot</option><option value="gateDenied">Gate denied</option><option value="damage">Damage</option><option value="other">Other</option></Select></div>
          <div><label className="label">What happened?</label><Textarea aria-label="Dispute details" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add details for the admin team…" /></div>
          <Button className="w-full" onClick={submitDispute} disabled={busy}>Submit dispute</Button>
        </div>
      </Modal>

      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="Rate your parking">
        <div className="space-y-4">
          <div className="flex justify-center gap-2">
            {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" onClick={() => setRating(value)} aria-label={`${value} star${value > 1 ? 's' : ''}`} aria-pressed={rating === value}><Star size={30} className={value <= rating ? 'fill-accent text-accent' : 'text-line'} aria-hidden="true" /></button>)}
          </div>
          <Textarea aria-label="Review comment" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="How was the spot, host and access?" />
          <Button className="w-full" onClick={submitReview} disabled={busy}>Submit review</Button>
        </div>
      </Modal>

    </PageTransition>
  );
}
