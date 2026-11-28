import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowLeft, Camera, CheckCircle2, CloudOff, Keyboard, Loader2, QrCode, RefreshCcw, ScanLine, ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Button, Card, Input } from '../components/ui';
import { timeLabel } from '../lib/format';

const QUEUE_KEY = 'spotearn_guard_queue';

export default function GuardPage() {
  const { t } = useI18n();
  const [mode, setMode] = useState<'scan' | 'manual'>('manual');
  const [scanning, setScanning] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [otp, setOtp] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [guardName, setGuardName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [queue, setQueue] = useState<any[]>([]);
  const scannerRef = useRef<any>(null);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    setQueue(JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'));
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); stopScan(); };
  }, []);

  const startScan = async () => {
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      setScanning(true);
      scannerRef.current = new Html5Qrcode('guard-scanner');
      await scannerRef.current.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, (decoded: string) => {
        setQrToken(decoded);
        stopScan();
        toast.success('QR scanned. Enter gate OTP.');
      }, () => {});
    } catch (err) {
      setScanning(false);
      toast.error('Camera unavailable. Use manual entry.');
    }
  };

  const stopScan = () => {
    try { scannerRef.current?.stop(); scannerRef.current?.clear(); } catch {}
    scannerRef.current = null;
    setScanning(false);
  };

  const verify = async (payload?: any) => {
    const p = payload || { qrToken: qrToken.trim(), otp: otp.trim(), guardName, ...(photo ? { photo } : {}) };
    if (!p.qrToken || !p.otp) { toast.error('QR token and OTP required'); return; }
    setBusy(true);
    try {
      const { data } = await api.post('/guard/verify', p);
      setResult(data);
      setOtp('');
      if (!payload) { setQrToken(''); }
      toast.success(t('verified'));
      syncQueue();
    } catch (err) {
      if (!navigator.onLine) {
        const q = [...queue, p];
        localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
        setQueue(q);
        toast.info('Saved offline. Will sync when online.');
        setOtp(''); setQrToken('');
      } else {
        toast.error(getErrorMessage(err));
      }
    } finally { setBusy(false); }
  };

  const syncQueue = async () => {
    const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    if (!q.length) return;
    let ok = 0;
    for (const item of q) {
      try { await api.post('/guard/verify', item); ok++; } catch {}
    }
    localStorage.setItem(QUEUE_KEY, '[]');
    setQueue([]);
    toast.success(`Synced ${ok}/${q.length} offline verifications`);
  };

  return (
    <div className="min-h-screen bg-canvas">
      <div className="cred-invert">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-5">
          <p className="font-display text-[11px] font-bold text-on-dark">Gate verification · no login</p>
          <Link to="/" className="flex items-center gap-1.5 font-display text-[11px] font-bold text-on-dark hover:underline"><ArrowLeft size={13} aria-hidden="true" /> Home</Link>
        </div>
      </div>
      <div id="main-content" className="mx-auto max-w-lg px-5 py-6 md:py-10">
        <p className="eyebrow text-accent">Guard console</p>
        <h1 className="section-title mt-2">Verify entry</h1>
        <p className="mt-2 text-[15px] text-ink-2">Scan the driver's QR pass or enter the pass token and 4-digit OTP.</p>

        <AnimatePresence>
          {(!online || queue.length > 0) && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="mt-4 rounded-card border border-black border-dashed bg-surface p-4 text-[12px]">
                <p className="flex items-center gap-2 font-bold"><CloudOff size={16} aria-hidden="true" /> {t('offlineQueue')}</p>
                {queue.length > 0 && (
                  <button onClick={syncQueue} className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-black px-3 font-display text-[11px] font-bold text-on-dark">
                    <RefreshCcw size={12} aria-hidden="true" /> {t('sync')} ({queue.length})
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {result?.verified && (
          <motion.div initial={{ scale: 0.97, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mt-4 rounded-card border-2 border-accent bg-accent p-6 text-center text-black" role="status" aria-live="assertive">
            <CheckCircle2 size={48} className="mx-auto" aria-hidden="true" />
            <p className="mt-3 font-display text-2xl font-bold">{t('verified')}</p>
            <p className="mt-1 text-[13px] font-bold">{result.booking?.spotId?.title || 'Spot'} · {result.booking?.driverId?.name || 'Driver'}</p>
            <p className="mt-1 text-[11px]">Checked in at {timeLabel(new Date().toISOString())}</p>
            <Button variant="secondary" className="mt-4 border-black bg-surface" onClick={() => setResult(null)}>Verify another</Button>
          </motion.div>
        )}

        <Card className="mt-4 p-5 shadow-sm md:p-6">
          <div className="mb-5 grid grid-cols-2 gap-2" role="tablist" aria-label="Verification mode">
            <button role="tab" aria-selected={mode === 'manual'} onClick={() => { stopScan(); setMode('manual'); }} className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border font-display text-[12px] font-bold ${mode === 'manual' ? 'border-black bg-black text-on-dark' : 'border-line bg-surface text-ink-2'}`}><Keyboard size={14} aria-hidden="true" /> Manual</button>
            <button role="tab" aria-selected={mode === 'scan'} onClick={() => setMode('scan')} className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border font-display text-[12px] font-bold ${mode === 'scan' ? 'border-black bg-black text-on-dark' : 'border-line bg-surface text-ink-2'}`}><ScanLine size={14} aria-hidden="true" /> Camera</button>
          </div>

          {mode === 'scan' && (
            <div className="mb-5">
              <div id="guard-scanner" className="overflow-hidden rounded-xl border border-line bg-black" style={{ minHeight: scanning ? 240 : 120 }} />
              {!scanning ? (
                <Button variant="secondary" className="mt-3 w-full" onClick={startScan}><Camera size={16} aria-hidden="true" /> Start camera</Button>
              ) : (
                <Button variant="secondary" className="mt-3 w-full" onClick={stopScan}>Stop camera</Button>
              )}
            </div>
          )}

          <div className="space-y-4">
            <div><label className="label" htmlFor="guard-token">QR or pass token</label><Input id="guard-token" value={qrToken} onChange={(e) => setQrToken(e.target.value)} placeholder="Paste token or scan QR" /></div>
            <div>
              <label className="label" htmlFor="guard-otp">4-digit gate OTP</label>
              <Input id="guard-otp" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" inputMode="numeric" className="text-center font-display text-2xl tracking-[0.4em]" />
            </div>
            <div><label className="label" htmlFor="guard-name">Your name (optional)</label><Input id="guard-name" value={guardName} onChange={(e) => setGuardName(e.target.value)} placeholder="For audit" /></div>
            <label className="flex min-h-[56px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line p-3 text-[12px] text-ink-2 hover:border-black">
              <Camera size={16} className="text-accent" aria-hidden="true" /> {photo ? 'Proof photo ready' : 'Add optional entry photo'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setPhoto(String(reader.result));
                reader.readAsDataURL(file);
              }} />
            </label>
            {photo && <img src={photo} alt="Entry proof" className="h-24 w-full rounded-xl object-cover" />}
            <Button className="w-full" size="lg" onClick={() => verify()} disabled={busy || !qrToken || otp.length < 4} loading={busy}>
              <ShieldCheck size={18} aria-hidden="true" /> {t('verifyEntry')}
            </Button>
          </div>
        </Card>

        <p className="mt-4 text-center text-[10px] leading-4 text-ink-2"><QrCode size={11} className="mr-1 inline" aria-hidden="true" /> Offline fallback: the OTP works without internet. Queued verifications sync later.</p>
      </div>
    </div>
  );
}
