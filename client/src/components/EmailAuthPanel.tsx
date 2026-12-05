import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRight, Mail, ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../store/auth';
import { Button, Input } from './ui';

type View = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

export default function EmailAuthPanel({ role, target }: { role: 'driver' | 'host'; target: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useAuth((s) => s.setAuth);
  const params = new URLSearchParams(location.search);
  const initialVerify = params.get('verify') || '';
  const initialReset = params.get('reset') || '';
  const [view, setView] = useState<View>(initialVerify ? 'verify' : initialReset ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [token, setToken] = useState(initialVerify || initialReset);
  const [busy, setBusy] = useState(false);
  const [demoToken, setDemoToken] = useState('');

  const finish = (data: any) => {
    setAuth(data.token, data.user, data.refreshToken);
    toast.success(`Welcome, ${data.user.name.split(' ')[0]}!`);
    if (data.user.role === 'admin') navigate('/admin');
    else navigate(target);
  };

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/password/login', { email, password });
      finish(data);
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };

  const register = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/password/register', { name, email, phone, password, role });
      if (data.devToken) {
        setDemoToken(data.devToken);
        setToken(data.devToken);
        toast.success('Local verification token created');
      } else {
        toast.success('Check your email to verify your account');
      }
      setView('verify');
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/email/verify', { token });
      finish(data);
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };

  const forgot = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/password/forgot', { email });
      if (data.devToken) {
        setDemoToken(data.devToken);
        setToken(data.devToken);
        toast.success('Local reset token created');
      } else {
        toast.success('If that email exists, a reset link has been sent');
      }
      setView('reset');
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };

  const reset = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post('/auth/password/reset', { token, password });
      toast.success('Password reset. Sign in with your new password.');
      setView('login');
      setPassword('');
      setDemoToken('');
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setBusy(false); }
  };

  if (view === 'register') {
    return (
      <form className="mt-6 space-y-4" onSubmit={register}>
        <div><label className="label" htmlFor="email-name">Full name</label><Input id="email-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" /></div>
        <div><label className="label" htmlFor="email-address">Email</label><Input id="email-address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></div>
        <div><label className="label" htmlFor="email-phone">Phone</label><Input id="email-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 15))} placeholder="9876543210" inputMode="numeric" autoComplete="tel" /></div>
        <div><label className="label" htmlFor="email-password">Password</label><Input id="email-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8+ characters, letter and number" autoComplete="new-password" /><p className="mt-1 text-[10px] text-ink-2">Use at least 8 characters with a letter and a number.</p></div>
        <Button type="submit" className="w-full" disabled={busy} loading={busy}><Mail size={16} aria-hidden="true" /> Create account</Button>
        <button type="button" onClick={() => setView('login')} className="w-full text-[11px] font-bold text-ink-2 hover:text-black">Already have an account? Sign in</button>
      </form>
    );
  }

  if (view === 'verify') {
    return (
      <form className="mt-6 space-y-4" onSubmit={verify}>
        <p className="rounded-xl border border-line bg-canvas p-3 text-[12px] leading-5 text-ink-2">Open the verification link sent to your email, or paste the token below.</p>
        <div><label className="label" htmlFor="verify-token">Verification token</label><Input id="verify-token" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="one-time-code" /></div>
        {demoToken && <button type="button" onClick={() => setToken(demoToken)} className="text-[11px] font-bold underline decoration-accent decoration-2 underline-offset-4">Use local demo token</button>}
        <Button type="submit" className="w-full" disabled={busy || !token} loading={busy}><ShieldCheck size={16} aria-hidden="true" /> Verify email</Button>
        <button type="button" onClick={() => setView('login')} className="w-full text-[11px] font-bold text-ink-2 hover:text-black">Back to sign in</button>
      </form>
    );
  }

  if (view === 'forgot') {
    return (
      <form className="mt-6 space-y-4" onSubmit={forgot}>
        <div><label className="label" htmlFor="forgot-email">Email</label><Input id="forgot-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></div>
        <Button type="submit" className="w-full" disabled={busy} loading={busy}>Send reset link</Button>
        <button type="button" onClick={() => setView('login')} className="w-full text-[11px] font-bold text-ink-2 hover:text-black">Back to sign in</button>
      </form>
    );
  }

  if (view === 'reset') {
    return (
      <form className="mt-6 space-y-4" onSubmit={reset}>
        <p className="rounded-xl border border-line bg-canvas p-3 text-[12px] leading-5 text-ink-2">Paste the reset token from your email and choose a new password.</p>
        <div><label className="label" htmlFor="reset-token">Reset token</label><Input id="reset-token" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="one-time-code" /></div>
        <div><label className="label" htmlFor="reset-password">New password</label><Input id="reset-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></div>
        {demoToken && <button type="button" onClick={() => setToken(demoToken)} className="text-[11px] font-bold underline decoration-accent decoration-2 underline-offset-4">Use local demo token</button>}
        <Button type="submit" className="w-full" disabled={busy || !token || !password} loading={busy}>Reset password</Button>
        <button type="button" onClick={() => setView('login')} className="w-full text-[11px] font-bold text-ink-2 hover:text-black">Back to sign in</button>
      </form>
    );
  }

  return (
    <form className="mt-6 space-y-4" onSubmit={login}>
      <div><label className="label" htmlFor="login-email">Email</label><Input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></div>
      <div>
        <div className="flex items-center justify-between"><label className="label" htmlFor="login-password">Password</label><button type="button" onClick={() => setView('forgot')} className="mb-1.5 text-[10px] font-bold text-ink-2 hover:text-black">Forgot?</button></div>
        <Input id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      </div>
      <Button type="submit" className="w-full" disabled={busy} loading={busy}>Sign in with email <ArrowRight size={16} aria-hidden="true" /></Button>
      <button type="button" onClick={() => setView('register')} className="w-full text-[11px] font-bold text-ink-2 hover:text-black">Create an account with email</button>
    </form>
  );
}
