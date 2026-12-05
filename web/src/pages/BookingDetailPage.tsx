import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import jsPDF from 'jspdf';
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, Copy, Download, MapPin, MessageCircle, Star, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton, Spinner } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatDateTime, paiseToRupees } from '@/lib/format';
import type { BookingRow, PrivateBooking } from '@/lib/types';

export default function BookingDetailPage() {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const [busy, setBusy] = useState(false);

  const bookingQ = useQuery({ queryKey: ['challenge-booking', id], queryFn: async () => {
    const [{ data: booking, error: bookingError }, { data: privateData, error: privateError }] = await Promise.all([
      supabase.from('bookings').select('*').eq('id', id).single(),
      supabase.rpc('booking_private', { p_booking_id: id }),
    ]);
    if (bookingError) throw bookingError;
    if (privateError) throw privateError;
    return { booking: booking as BookingRow, privateData: privateData as PrivateBooking };
  } });
  const booking = bookingQ.data?.booking;
  const privateData = bookingQ.data?.privateData;

  useEffect(() => {
    if (!profile || !id) return;
    const load = async () => {
      const { data } = await supabase.from('messages').select('*').eq('booking_id', id).order('created_at', { ascending: true }).limit(100);
      setMessages(data || []);
    };
    void load();
    const channel = supabase.channel(`booking-messages:${id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `booking_id=eq.${id}` }, (event) => setMessages((items) => [...items, event.new])).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, profile?.id]);

  const ownBooking = useMemo(() => booking && profile && (booking.driver_id === profile.id || booking.host_id === profile.id), [booking, profile]);

  const callRpc = async (name: string, args: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc(name, { p_booking_id: id, ...args });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['challenge-booking', id] });
      await qc.invalidateQueries({ queryKey: ['my-bookings'] });
      toast.success('Booking updated');
      return data;
    } catch (error: any) { toast.error(error.message || 'Action failed'); return null; }
    finally { setBusy(false); }
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!message.trim() || !profile) return;
    const { error } = await supabase.from('messages').insert({ booking_id: id, sender_id: profile.id, body: message.trim() });
    if (error) toast.error(error.message); else setMessage('');
  };

  const submitReview = async () => {
    if (!booking || !profile) return;
    const toUser = profile.id === booking.driver_id ? booking.host_id : booking.driver_id;
    const { error } = await supabase.from('reviews').insert({ booking_id: id, from_user: profile.id, to_user: toUser, rating, comment: review.trim() });
    if (error) toast.error(error.message); else toast.success('Review submitted');
  };

  const raiseDispute = async () => {
    if (!booking || !profile) return;
    const reason = window.prompt('Reason: Overstay, Wrong spot, Gate denied, or Damage');
    if (!reason) return;
    const details = window.prompt('Add details for the support team (optional)') || '';
    const { error } = await supabase.from('disputes').insert({ booking_id: id, raised_by: profile.id, reason, details });
    if (error) toast.error(error.message); else toast.success('Dispute submitted');
  };

  const downloadReceipt = () => {
    if (!booking || !privateData) return;
    const pdf = new jsPDF();
    pdf.setFillColor(255, 200, 0); pdf.rect(0, 0, 210, 34, 'F');
    pdf.setTextColor(10, 10, 10); pdf.setFontSize(22); pdf.text('SpotEarn', 16, 22);
    pdf.setFontSize(11); pdf.text('PARKING RECEIPT', 150, 21);
    pdf.setTextColor(30, 30, 30); pdf.setFontSize(12);
    pdf.text(`Booking ${booking.id.slice(0, 8).toUpperCase()}`, 16, 52);
    pdf.text(`Spot: ${privateData.spot_title}`, 16, 64);
    pdf.text(`Address: ${privateData.address}`, 16, 76);
    pdf.text(`From: ${formatDateTime(booking.start_time)}`, 16, 88);
    pdf.text(`To: ${formatDateTime(booking.end_time)}`, 16, 100);
    pdf.text(`Status: ${booking.status}`, 16, 112);
    pdf.line(16, 124, 194, 124);
    pdf.text(`Base: Rs ${paiseToRupees(booking.base_amount_paise)}`, 16, 138);
    pdf.text(`Platform fee: Rs ${paiseToRupees(booking.commission_paise)}`, 16, 150);
    pdf.text(`GST: Rs ${paiseToRupees(booking.gst_paise)}`, 16, 162);
    pdf.setFontSize(16); pdf.text(`Total: Rs ${paiseToRupees(booking.total_amount_paise)}`, 16, 182);
    pdf.setFontSize(9); pdf.setTextColor(110, 110, 110); pdf.text('Generated by SpotEarn. Keep this receipt for your records.', 16, 270);
    pdf.save(`spotearn-receipt-${booking.id.slice(0,8)}.pdf`);
  };

  if (bookingQ.isLoading) return <AppShell><Skeleton className="h-96 rounded-xl" /></AppShell>;
  if (bookingQ.error || !booking || !privateData || !ownBooking) return <AppShell><Card className="p-6"><h1 className="font-extrabold">Booking unavailable</h1><p className="mt-2 text-sm text-muted-foreground">This booking may not belong to your account.</p><Link to="/bookings"><Button className="mt-4">Back to bookings</Button></Link></Card></AppShell>;

  return (
    <AppShell>
      <Link to="/bookings" className="mb-4 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground"><ArrowLeft size={16} /> Bookings</Link>
      <div className="grid gap-4 lg:grid-cols-[1fr_.85fr]">
        <section className="space-y-4">
          <Card className="p-5 sm:p-7">
            <div className="flex items-start justify-between gap-3"><div><Badge variant={booking.status === 'checked_in' ? 'success' : 'secondary'}>{booking.status.replace('_',' ')}</Badge><h1 className="mt-3 text-2xl font-extrabold">{privateData.spot_title}</h1><p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={15} /> {privateData.address} · {privateData.building_name} · Slot {privateData.slot_no}</p></div><Button variant="outline" size="icon" aria-label="Download receipt" onClick={downloadReceipt}><Download size={17} /></Button></div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-md bg-secondary p-3"><p className="text-[10px] text-muted-foreground">Start</p><p className="mt-1 text-sm font-bold">{formatDateTime(booking.start_time)}</p></div><div className="rounded-md bg-secondary p-3"><p className="text-[10px] text-muted-foreground">End</p><p className="mt-1 text-sm font-bold">{formatDateTime(booking.end_time)}</p></div></div>
            {booking.qr_token && <div className="mt-5 flex flex-col items-center rounded-md border border-border bg-white p-5 text-[#1F1F1F]"><QRCodeSVG value={booking.qr_token} size={180} level="H" includeMargin /><p className="mt-3 text-xs font-bold">Entry QR</p><p className="mt-2 text-[10px] text-[#666666]">Show this pass to the guard at the gate</p><div className="mt-4 rounded-md bg-primary px-5 py-3 text-center text-primary-foreground"><p className="text-[9px] font-bold uppercase">Gate OTP</p><p className="text-2xl font-black tracking-[.25em]">{privateData.gate_otp || booking.gate_otp}</p></div></div>}
            {booking.status === 'checked_in' && <Link to={`/session/${id}`} className="mt-4 block"><Button variant="success" className="w-full"><Clock3 size={16} /> Open live session</Button></Link>}
            <div className="mt-4 flex flex-wrap gap-2">
              {['confirmed','checked_in'].includes(booking.status) && <Button variant="outline" onClick={() => callRpc('extend_booking', { p_minutes: 30 })} disabled={busy}>Extend +30 min</Button>}
              {['confirmed','checked_in'].includes(booking.status) && profile?.id===booking.host_id && !booking.early_return_at && <Button variant="outline" onClick={() => callRpc('request_early_return')} disabled={busy}>I am returning early</Button>}
              {['confirmed','checked_in'].includes(booking.status) && profile?.id===booking.host_id && !booking.early_return_at && <Button variant="outline" onClick={() => callRpc('request_early_return')} disabled={busy}>Host returning early</Button>}
              {['confirmed','checked_in'].includes(booking.status) && <Button variant="secondary" onClick={() => callRpc('checkout_booking')} disabled={busy}><CheckCircle2 size={15} /> End session</Button>}
              {['hold','confirmed'].includes(booking.status) && <Button variant="destructive" onClick={() => callRpc('cancel_booking', { p_reason: 'driver_cancelled' })} disabled={busy}><XCircle size={15} /> Cancel</Button>}
              {['checked_out','cancelled','no_show'].includes(booking.status) && <Button variant="outline" onClick={submitReview}><Star size={15} /> Submit review</Button>}
              <Button variant="ghost" onClick={raiseDispute}>Raise dispute</Button>
            </div>
          </Card>
          <Card className="p-5"><h2 className="font-extrabold">Host contact</h2><p className="mt-2 text-sm">{privateData.host_name} · {privateData.host_phone}</p><p className="mt-1 text-xs text-muted-foreground">Contact details are visible only to booking participants.</p></Card>
        </section>
        <aside className="space-y-4">
          <Card className="p-5"><h2 className="font-extrabold">Booking total</h2><div className="mt-4 space-y-2 text-sm"><div className="flex justify-between"><span className="text-muted-foreground">Base</span><span>₹{paiseToRupees(booking.base_amount_paise)}</span></div><div className="flex justify-between"><span className="text-muted-foreground">Platform fee</span><span>₹{paiseToRupees(booking.commission_paise)}</span></div><div className="flex justify-between"><span className="text-muted-foreground">GST</span><span>₹{paiseToRupees(booking.gst_paise)}</span></div><div className="flex justify-between border-t border-border pt-3 font-extrabold"><span>Total</span><span className="text-primary">₹{paiseToRupees(booking.total_amount_paise)}</span></div></div></Card>
          <Card className="p-5"><div className="flex items-center justify-between"><h2 className="font-extrabold">Chat</h2><MessageCircle size={17} className="text-primary" /></div><div className="mt-3 max-h-56 space-y-2 overflow-y-auto">{messages.length === 0 && <p className="text-xs text-muted-foreground">Send the host a message about arrival or gate access.</p>}{messages.map((item) => <div key={item.id} className={`max-w-[85%] rounded-md p-2 text-xs ${item.sender_id === profile?.id ? 'ml-auto bg-primary text-primary-foreground' : 'bg-secondary'}`}>{item.body}</div>)}</div><form onSubmit={sendMessage} className="mt-3 flex gap-2"><Input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Message host" aria-label="Message host" /><Button size="icon" aria-label="Send message" disabled={!message.trim()}><MessageCircle size={16} /></Button></form></Card>
          {booking.status === 'checked_out' && <Card className="p-5"><h2 className="font-extrabold">Rate this booking</h2><div className="mt-3 flex gap-1" role="radiogroup" aria-label="Rating">{[1,2,3,4,5].map((value) => <button key={value} type="button" aria-label={`${value} stars`} aria-pressed={rating===value} onClick={() => setRating(value)}><Star size={22} className={value<=rating?'fill-primary text-primary':'text-muted-foreground'} /></button>)}</div><Textarea className="mt-3" value={review} onChange={(event) => setReview(event.target.value)} maxLength={1000} placeholder="Share your experience" /><Button className="mt-3 w-full" onClick={submitReview}>Submit review</Button></Card>}
        </aside>
      </div>
    </AppShell>
  );
}
