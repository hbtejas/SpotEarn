import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth, type Role } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function AuthPage() {
  const { sendOtp, verifyOtp } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('driver');
  const [otp, setOtp] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState('');

  const authErrorMessage = (error: unknown) => error instanceof ApiError && error.status >= 500 ? t('authServiceUnavailable')
    : error instanceof ApiError && error.status === 404 ? t('authServiceUnavailable')
      : error instanceof ApiError && error.status === 429 ? 'Too many attempts. Please wait before trying again.'
        : t('error');

  const requestOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!consent) { setFormError(t('consentRequired')); return; }
    setBusy(true); setFormError('');
    try {
      await sendOtp(phone);
      setSent(true);
      toast.success(t('sendOtp'));
    } catch (error) {
      setFormError(authErrorMessage(error));
      toast.error(authErrorMessage(error));
    } finally { setBusy(false); }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (otp.length !== 6) { setFormError('Enter the 6-digit OTP.'); return; }
    setBusy(true); setFormError('');
    try {
      const profile = await verifyOtp(phone, otp, name || undefined, role);
      toast.success(`Welcome, ${profile.name.split(' ')[0]}`);
      navigate(params.get('next') || (profile.role === 'host' ? '/host' : '/search'), { replace: true });
    } catch (error) {
      setFormError(authErrorMessage(error));
      toast.error(authErrorMessage(error));
    } finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="mx-auto grid max-w-4xl overflow-hidden rounded-xl border border-border bg-card md:grid-cols-[.9fr_1.1fr]">
        <aside className="hidden flex-col justify-between bg-[#E8EFFC] p-8 text-foreground md:flex">
          <div><p className="text-xs font-extrabold uppercase tracking-[.15em]">SpotEarn Bengaluru</p><h1 className="mt-5 text-4xl font-extrabold tracking-[-.05em]">Find a spot. Skip the circle.</h1><p className="mt-4 text-sm text-muted-foreground">Book trusted private parking near where you need to be.</p></div>
          <div className="flex items-center gap-2 text-xs font-bold"><ShieldCheck size={16} /> Payments held securely until checkout</div>
        </aside>
        <section className="p-5 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[.14em] text-primary">Phone verification</p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-[-.04em]">{sent ? 'Verify your number' : t('signInTitle')}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{sent ? `Enter the code sent to ${phone}` : t('signInSub')}</p>
          {!sent ? (
            <form onSubmit={requestOtp} className="mt-6 space-y-4">
              <div><Label htmlFor="auth-phone">{t('phone')}</Label><Input id="auth-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g,'').slice(0,10))} inputMode="numeric" autoComplete="tel" placeholder="9123456789" /></div>
              <div><Label htmlFor="auth-name">Name (new accounts)</Label><Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" /></div>
              <div><Label htmlFor="auth-role">I am here as</Label><select id="auth-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="h-11 w-full rounded-md border border-input bg-secondary px-3 text-sm"><option value="driver">Driver</option><option value="host">Parking host</option></select></div>
              <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#3333CC]" /><span>{t('consent')} · <Link to="/legal/privacy" className="text-primary underline">Privacy</Link> · <Link to="/legal/terms" className="text-primary underline">Terms</Link></span></label>
              <Button type="submit" className="w-full" disabled={busy || phone.length < 10 || !consent}>{busy ? <Spinner /> : <>{t('sendOtp')} <ArrowRight size={16} /></>}</Button>
              {formError && <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 p-3 text-xs leading-5 text-danger">{formError}</p>}
              <p className="rounded-md bg-secondary p-3 text-[11px] text-muted-foreground">{t('demoAccounts')} · {t('demoOtp')}</p>
            </form>
          ) : (
            <form onSubmit={verify} className="mt-6 space-y-4">
              <div><Label htmlFor="auth-otp">{t('otp')}</Label><Input id="auth-otp" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g,'').slice(0,6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" /></div>
              <Button type="submit" className="w-full" disabled={busy || otp.length !== 6}>{busy ? <Spinner /> : t('verify')}</Button>
              {formError && <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 p-3 text-xs leading-5 text-danger">{formError}</p>}
              <button type="button" className="w-full text-xs font-bold text-muted-foreground underline" onClick={() => { setSent(false); setOtp(''); }}>{t('back')}</button>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
