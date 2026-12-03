import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, Loader2, Mail, Phone, ShieldCheck, Upload, UserRound } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../store/auth';
import { useI18n } from '../lib/i18n';
import { Button, Card, Input, Select } from '../components/ui';
import { Logo } from '../components/layout';
import EmailAuthPanel from '../components/EmailAuthPanel';
import type { VehicleType } from '../lib/types';

const VEHICLES: { value: VehicleType; label: string }[] = [
  { value: 'bike', label: 'Bike' }, { value: 'scooter', label: 'Scooter' }, { value: 'hatchback', label: 'Hatchback' },
  { value: 'sedan', label: 'Sedan' }, { value: 'suv', label: 'SUV' }, { value: 'ev', label: 'EV' },
];

export default function AuthPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useAuth((s) => s.setAuth);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('hatchback');
  const [role, setRole] = useState<'driver' | 'host'>((location.state as any)?.role || 'driver');
  const [method, setMethod] = useState<'phone' | 'email'>(() => {
    const params = new URLSearchParams(location.search);
    return params.get('verify') || params.get('reset') ? 'email' : 'phone';
  });
  const [rc, setRc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const intentRole = (location.state as any)?.role;
  const target = (location.state as any)?.from || (intentRole === 'host' ? '/app/list' : '/app/search');

  const sendOtp = async (overridePhone?: string) => {
    const p = (overridePhone || phone).replace(/\D/g, '');
    if (p.length < 10) { toast.error('Enter a 10-digit phone number'); return; }
    setBusy(true);
    try {
      const { data } = await api.post('/auth/send-otp', { phone: p });
      setPhone(p);
      setStep('otp');
      toast.success(`OTP sent. Demo code: ${data.demoOtp || '123456'}`);
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const verify = async (quickPhone?: string) => {
    const p = (quickPhone || phone).replace(/\D/g, '');
    if ((quickPhone || otp).length < 4) { toast.error('Enter the 6-digit OTP'); return; }
    setBusy(true);
    try {
      const { data } = await api.post('/auth/verify-otp', {
        phone: p,
        otp: quickPhone ? '123456' : otp,
        name: quickPhone ? (quickPhone === '9876543210' ? 'Rahul Sharma' : quickPhone === '9123456789' ? 'Arjun Mehta' : quickPhone === '9000000000' ? 'Admin' : name || undefined) : name || undefined,
        vehicleNumber: quickPhone ? undefined : vehicleNumber || undefined,
        vehicleType: quickPhone ? undefined : vehicleType,
        role: quickPhone ? (quickPhone === '9876543210' ? 'host' : quickPhone === '9000000000' ? undefined : 'driver') : role,
      });
      setAuth(data.token, data.user, data.refreshToken);
      toast.success(`Welcome, ${data.user.name.split(' ')[0]}!`);
      if (data.user.role === 'admin') navigate('/admin');
      else navigate(target);
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const demoLogin = async (p: string) => {
    setBusy(true);
    try {
      await api.post('/auth/send-otp', { phone: p });
      await verify(p);
    } catch (err) { toast.error(getErrorMessage(err)); setBusy(false); }
  };

  const google = async () => {
    setBusy(true);
    try {
      const { data } = await api.post('/auth/google-mock', { name: 'Google Guest' });
      setAuth(data.token, data.user, data.refreshToken);
      toast.success('Signed in with Google (demo)');
      navigate(target);
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const onRc = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRc(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5 md:px-10">
        <Logo />
        <div className="flex items-center gap-2">
          <Link to="/" className="flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> Home</Link>
        </div>
      </header>
      <main id="main-content" className="mx-auto grid max-w-6xl items-start gap-6 px-5 py-6 md:grid-cols-[1fr_420px] md:px-10 md:py-12">
        <div className="cred-invert hidden rounded-card p-8 md:block">
          <span className="inline-flex items-center gap-1.5 rounded-2xl border border-accent px-3 py-1.5 font-display text-[10px] font-bold text-accent">Trusted parking in India</span>
          <h1 className="mt-8 font-display text-[40px] font-bold leading-[1.02] tracking-[-0.04em] text-on-dark">
            Park smarter.
            <span className="mt-2 block font-editorial font-normal text-accent">Earn while you're away.</span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-6 text-on-dark/70">Verified neighbours, escrowed payments and gates that open with a QR pass.</p>
          <div className="mt-8 space-y-3">
            {[
              ['Phone verified accounts', 'Only real numbers can list or book.'],
              ['Escrow protection', 'Hosts get paid after checkout, not before.'],
              ['Live availability', 'A booked spot disappears for everyone instantly.'],
            ].map(([title, body]) => (
              <div key={title} className="flex gap-3 rounded-card border border-on-dark/20 p-4">
                <ShieldCheck className="mt-0.5 shrink-0 text-accent" size={18} aria-hidden="true" />
                <div><p className="font-display text-[13px] font-bold text-on-dark">{title}</p><p className="mt-1 text-[11px] text-on-dark/60">{body}</p></div>
              </div>
            ))}
          </div>
        </div>

        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[11px] font-bold text-ink-2"><UserRound size={14} aria-hidden="true" /> {t('authTitle')}</div>
            <h2 className="mt-2 font-display text-[28px] font-bold tracking-[-0.03em]">{method === 'email' ? 'Continue with email' : step === 'phone' ? 'Log in or sign up' : 'Verify your number'}</h2>
            <p className="mt-2 text-[13px] leading-6 text-ink-2">{method === 'email' ? 'Use email and password, or switch back to phone OTP any time.' : step === 'phone' ? 'Use your phone number. New accounts are created automatically.' : `We sent a demo OTP to ${phone}. Use 123456.`}</p>

            {step === 'phone' && (
              <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-canvas p-1" role="tablist" aria-label="Login method">
                <button type="button" role="tab" aria-selected={method === 'phone'} onClick={() => setMethod('phone')} className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg font-display text-[11px] font-bold ${method === 'phone' ? 'bg-surface shadow-sm' : 'text-ink-2'}`}><Phone size={14} aria-hidden="true" /> Phone OTP</button>
                <button type="button" role="tab" aria-selected={method === 'email'} onClick={() => setMethod('email')} className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg font-display text-[11px] font-bold ${method === 'email' ? 'bg-surface shadow-sm' : 'text-ink-2'}`}><Mail size={14} aria-hidden="true" /> Email</button>
              </div>
            )}

            {method === 'email' ? (
              <div>
                <EmailAuthPanel role={role} target={target} />
                <button type="button" onClick={() => { setMethod('phone'); setStep('phone'); }} className="mt-3 w-full text-[11px] font-bold text-ink-2 hover:text-black">Use phone OTP instead</button>
              </div>
            ) : step === 'phone' ? (
              <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); sendOtp(); }}>
                <div>
                  <label className="label" htmlFor="auth-phone">{t('phone')}</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-ink-2">+91</span>
                    <Input id="auth-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="9876543210" inputMode="numeric" className="pl-12" autoFocus />
                  </div>
                </div>
                <div>
                  <label className="label">I want to</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['driver', 'host'] as const).map((choice) => (
                      <button type="button" key={choice} onClick={() => setRole(choice)} aria-pressed={role === choice} className={`min-h-[60px] rounded-xl border p-3 text-left font-display text-[12px] font-bold ${role === choice ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2'}`}>
                        {choice === 'driver' ? 'Find parking' : 'Earn from parking'}
                      </button>
                    ))}
                  </div>
                </div>
                <Button type="submit" disabled={busy} loading={busy} className="w-full"><Phone size={17} aria-hidden="true" /> {t('sendOtp')}</Button>
                <div className="flex items-center gap-2 text-[10px] text-ink-2"><span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" /></div>
                <Button type="button" variant="secondary" onClick={google} disabled={busy} className="w-full">Continue with Google <span className="text-[10px] text-ink-2">(demo)</span></Button>
                <div className="rounded-xl border border-line bg-canvas p-3">
                  <p className="mb-2 text-[10px] font-bold text-ink-2">Quick demo login · OTP 123456</p>
                  <div className="grid gap-2">
                    {[
                      ['Host · Rahul', '9876543210'],
                      ['Driver · Arjun', '9123456789'],
                      ['Admin · Demo', '9000000000'],
                    ].map(([label, number]) => (
                      <button key={number} type="button" onClick={() => demoLogin(number)} disabled={busy} className="flex min-h-[44px] items-center justify-between rounded-xl border border-line bg-surface px-3 text-left text-[11px] font-bold hover:border-black disabled:opacity-50">
                        <span>{label}</span><span className="font-normal text-ink-2">{number}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            ) : (
              <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); verify(); }}>
                <div>
                  <label className="label" htmlFor="auth-otp">{t('otp')}</label>
                  <Input id="auth-otp" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="123456" inputMode="numeric" className="text-center font-display text-2xl tracking-[0.4em]" autoFocus />
                  <button type="button" onClick={() => setOtp('123456')} className="mt-2 text-[11px] font-bold underline decoration-accent decoration-2 underline-offset-4">{t('useDemoOtp')}</button>
                </div>
                <div>
                  <label className="label" htmlFor="auth-name">{t('fullName')}</label>
                  <Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label" htmlFor="auth-vehicle">{t('vehicleNumber')}</label><Input id="auth-vehicle" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())} placeholder="KA01AB1234" /></div>
                  <div><label className="label" htmlFor="auth-type">{t('vehicleType')}</label><Select id="auth-type" value={vehicleType} onChange={(e) => setVehicleType(e.target.value as VehicleType)}>{VEHICLES.map((vehicle) => <option key={vehicle.value} value={vehicle.value}>{vehicle.label}</option>)}</Select></div>
                </div>
                <div>
                  <label className="label">{t('uploadRc')}</label>
                  <label className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-canvas p-3 text-[12px] text-ink-2 hover:border-black">
                    <Upload size={18} className="text-accent" aria-hidden="true" />
                    <span className="flex-1">{rc ? 'RC preview ready' : 'Upload an RC photo for preview'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => onRc(e.target.files?.[0])} />
                  </label>
                  {rc && <img src={rc} alt="RC preview" className="mt-2 h-24 w-full rounded-xl object-cover" />}
                </div>
                <Button type="submit" disabled={busy} loading={busy} className="w-full">{t('verifyOtp')} <ArrowRight size={16} aria-hidden="true" /></Button>
                <button type="button" onClick={() => setStep('phone')} className="w-full text-[11px] font-bold text-ink-2 hover:text-black">Change number</button>
              </form>
            )}
          </Card>
          <p className="mt-3 text-center text-[10px] text-ink-2">Demo only · No real SMS, KYC or payment is processed.</p>
        </motion.div>
      </main>
    </div>
  );
}
