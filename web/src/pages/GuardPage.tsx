import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, DoorOpen, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { supabase, PHOTO_BUCKET } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

export default function GuardPage() {
  const { profile } = useAuth();
  const [qr, setQr] = useState('');
  const [otp, setOtp] = useState('');
  const [photo, setPhoto] = useState('');
  const [booking, setBooking] = useState<any>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!scannerOpen) return;
    const scanner = new Html5Qrcode('spotearn-qr-reader');
    scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, (value) => {
      setQr(value);
      setScannerOpen(false);
      void scanner.stop().catch(() => {});
    }, () => {}).catch((error) => { toast.error(error.message || 'Camera permission is unavailable'); setScannerOpen(false); });
    return () => { if (scanner.isScanning) void scanner.stop().catch(() => {}); };
  }, [scannerOpen]);

  const lookup = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('guard_booking_by_qr', { p_qr: qr.trim() });
      if (error) throw error;
      setBooking(data);
      toast.success('Pass found. Verify the OTP before gate action.');
    } catch (error: any) { setBooking(null); toast.error(error.message || 'Pass not found or outside your building'); }
    finally { setBusy(false); }
  };

  const capturePhoto = async (file?: File) => {
    if (!file || !profile) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) return toast.error('Use JPG, PNG, or WebP under 2 MB.');
    const path = `${profile.id}/guard/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
    const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type });
    if (error) toast.error(error.message); else { setPhoto(path); toast.success('Photo evidence attached'); }
  };

  const verify = async (action: 'entry' | 'exit') => {
    if (!booking?.id) return;
    setBusy(true);
    try {
      const rpc = action === 'entry' ? 'checkin_booking' : 'verify_exit';
      const args = action === 'entry'
        ? { p_booking_id: booking.id, p_otp: otp, p_photo: photo || null, p_guard_name: profile?.name || 'Guard' }
        : { p_booking_id: booking.id, p_otp: otp, p_guard_name: profile?.name || 'Guard', p_photo: photo || null };
      const { error } = await supabase.rpc(rpc, args);
      if (error) throw error;
      toast.success(action === 'entry' ? 'Entry verified' : 'Exit verified');
      setBooking({ ...booking, status: action === 'entry' ? 'checked_in' : booking.status === 'checked_in' ? 'checked_in' : booking.status, exit_verified_at: action === 'exit' ? new Date().toISOString() : booking.exit_verified_at });
    } catch (error: any) { toast.error(error.message || 'Verification failed'); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Building access</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Guard console</h1>
        <p className="mt-2 text-sm text-muted-foreground">Scan the booking QR or enter it manually. Your account is scoped to assigned buildings.</p>
        <Card className="mt-5 p-5 sm:p-7">
          <form onSubmit={lookup} className="space-y-4">
            <div className="flex gap-2"><div className="min-w-0 flex-1"><Label htmlFor="guard-qr">Booking QR token</Label><Input id="guard-qr" value={qr} onChange={(event) => setQr(event.target.value)} placeholder="Scan or paste pass token" /></div><Button type="button" variant="outline" className="mt-6" onClick={() => setScannerOpen((open) => !open)} aria-label="Toggle QR scanner"><Camera size={17} /></Button></div>
            {scannerOpen && <div id="spotearn-qr-reader" className="overflow-hidden rounded-md border border-border" />}
            <Button className="w-full" type="submit" disabled={busy || !qr}>{busy ? 'Checking…' : <><QrCode size={16}/> Look up pass</>}</Button>
          </form>
          {booking && <div className="mt-5 rounded-xl border border-border bg-secondary/60 p-4">
            <div className="flex items-start justify-between gap-3"><div><p className="font-bold">{booking.title || booking.spot_title || 'Parking booking'}</p><p className="mt-1 text-xs text-muted-foreground">{booking.building_name} · Slot {booking.slot_no || 'assigned on arrival'}</p></div><Badge variant={booking.status === 'checked_in' ? 'success' : 'warning'}>{String(booking.status).replace('_',' ')}</Badge></div>
            <div className="mt-4"><Label htmlFor="guard-otp">4-digit gate OTP</Label><Input id="guard-otp" inputMode="numeric" maxLength={4} value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g,'').slice(0,4))} placeholder="••••" /></div>
            <div className="mt-3"><Label htmlFor="guard-photo">Optional photo proof</Label><Input id="guard-photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => void capturePhoto(event.target.files?.[0])} /></div>
            <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="success" onClick={() => void verify('entry')} disabled={busy || otp.length !== 4 || booking.status !== 'confirmed'}><CheckCircle2 size={15}/> Verify entry</Button><Button variant="outline" onClick={() => void verify('exit')} disabled={busy || otp.length !== 4 || !['checked_in','confirmed'].includes(booking.status)}><DoorOpen size={15}/> Verify exit</Button></div>
            {booking.exit_verified_at && <p className="mt-3 text-center text-xs font-bold text-success">Exit verified · checkout still completes in the driver app.</p>}
          </div>}
          <p className="mt-4 text-[10px] leading-5 text-muted-foreground">Entry/exit verification records gate evidence. It does not settle payment or end the driver’s session.</p>
        </Card>
      </div>
    </AppShell>
  );
}
