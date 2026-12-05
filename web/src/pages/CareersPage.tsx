import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BriefcaseBusiness, CheckCircle2, Code2, MapPin, Users } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { careerApplicationSchema, submitCareerApplication } from '@/lib/career';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { logSupabaseError } from '@/lib/supabase-errors';

const initialForm = { name: '', email: '', resumeUrl: '', portfolioUrl: '', motivation: '', consent: false, website: '' };

export default function CareersPage() {
  const { t } = useI18n();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const update = (field: keyof typeof initialForm, value: string | boolean) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const parsed = careerApplicationSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) nextErrors[String(issue.path[0])] = issue.message;
      setErrors(nextErrors);
      document.getElementById(`career-${String(parsed.error.issues[0]?.path[0])}`)?.focus();
      return;
    }
    setSubmitting(true); setSubmitError('');
    try {
      await submitCareerApplication(parsed.data, async (input) => await supabase.rpc('submit_career_application', input));
      setSubmitted(true);
    } catch (error) {
      logSupabaseError('career-application', error);
      setSubmitError(t('applicationUnavailable'));
    } finally { setSubmitting(false); }
  };

  return (
    <AppShell>
      <Link to="/" className="mb-6 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground"><ArrowLeft size={15} />Back to SpotEarn</Link>
      <section className="relative overflow-hidden rounded-[24px] bg-[#191919] p-6 text-white sm:p-10 lg:p-14">
        <div className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-primary/30 blur-3xl" />
        <div className="relative grid gap-10 lg:grid-cols-[1.1fr_.9fr] lg:items-end">
          <div><Badge variant="warning">{t('careersEyebrow')}</Badge><h1 className="mt-6 max-w-[13ch] text-4xl font-extrabold leading-[1.04] tracking-[-.055em] sm:text-6xl">{t('careersTitle')}</h1><p className="mt-5 max-w-xl text-sm leading-7 text-white/65 sm:text-base">{t('careersIntro')}</p></div>
          <div className="grid grid-cols-3 gap-3 text-center">{[{ icon: Code2, label: 'Real impact' }, { icon: Users, label: 'Small team' }, { icon: MapPin, label: 'Bengaluru' }].map(({ icon: Icon, label }) => <div key={label} className="rounded-xl border border-white/10 bg-white/5 p-4"><Icon size={19} className="mx-auto text-[#FFC700]" /><p className="mt-2 text-[10px] font-bold text-white/70">{label}</p></div>)}</div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.05fr]">
        <section aria-labelledby="role-title">
          <Card className="overflow-hidden">
            <div className="border-b border-border bg-[#E8EFFC] p-6 sm:p-8"><div className="flex items-center justify-between gap-3"><Badge variant="success">{t('openRole')}</Badge><BriefcaseBusiness size={22} className="text-primary" /></div><h2 id="role-title" className="mt-5 text-2xl font-extrabold tracking-[-.04em] sm:text-3xl">{t('sdeIntern')}</h2><p className="mt-3 text-xs font-semibold text-muted-foreground">{t('internshipLocation')} · {t('internshipType')}</p><a href="#apply" className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary">{t('applyNow')}<ArrowRight size={15} /></a></div>
            <div className="space-y-7 p-6 sm:p-8">
              <div><h3 className="font-extrabold">{t('responsibilities')}</h3><ul className="mt-3 space-y-3 text-sm leading-6 text-muted-foreground">{['Build and improve responsive React and TypeScript features used by drivers and hosts.', 'Work with product and design to turn real parking problems into simple interfaces.', 'Write tests, review code, and help keep the service reliable as usage grows.', 'Learn production workflows for APIs, databases, accessibility, and deployment.'].map((item) => <li key={item} className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{item}</li>)}</ul></div>
              <div><h3 className="font-extrabold">{t('requirements')}</h3><ul className="mt-3 space-y-3 text-sm leading-6 text-muted-foreground">{['Currently pursuing or recently completed a degree in computer science or a related field.', 'Working knowledge of JavaScript or TypeScript and the fundamentals of web development.', 'Curiosity, clear communication, and willingness to learn from feedback.', 'A project, repository, or portfolio that shows how you think and build.'].map((item) => <li key={item} className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{item}</li>)}</ul></div>
              <div className="rounded-xl bg-secondary p-4 text-xs leading-6 text-muted-foreground">This is our first advertised opening. Applications are reviewed on a rolling basis. We do not charge candidates at any stage.</div>
            </div>
          </Card>
        </section>

        <section id="apply" className="scroll-mt-24" aria-labelledby="apply-title">
          <Card className="p-6 sm:p-8">
            {submitted ? <div className="flex min-h-[420px] flex-col items-center justify-center text-center" role="status"><span className="grid h-16 w-16 place-items-center rounded-full bg-success/10 text-success"><CheckCircle2 size={30} /></span><h2 id="apply-title" className="mt-5 text-2xl font-extrabold">{t('internshipSubmitted')}</h2><p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{t('applicationSuccess')}</p><Link to="/" className="mt-6"><Button variant="outline">Back to home</Button></Link></div> : <>
              <h2 id="apply-title" className="text-2xl font-extrabold tracking-[-.04em]">{t('applicationTitle')}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{t('applicationPrivacy')}</p>
              <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
                <div><Label htmlFor="career-name">{t('fullName')}</Label><Input id="career-name" name="name" autoComplete="name" value={form.name} onChange={(event) => update('name', event.target.value)} maxLength={100} required aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'name-error' : undefined} />{errors.name && <p id="name-error" className="mt-1 text-xs text-danger">{errors.name}</p>}</div>
                <div><Label htmlFor="career-email">{t('email')}</Label><Input id="career-email" name="email" type="email" inputMode="email" autoComplete="email" value={form.email} onChange={(event) => update('email', event.target.value)} maxLength={254} required aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'email-error' : undefined} />{errors.email && <p id="email-error" className="mt-1 text-xs text-danger">{errors.email}</p>}</div>
                <div><Label htmlFor="career-resumeUrl">{t('resumeUrl')}</Label><Input id="career-resumeUrl" name="resumeUrl" type="url" inputMode="url" placeholder="https://drive.google.com/…" value={form.resumeUrl} onChange={(event) => update('resumeUrl', event.target.value)} required aria-invalid={Boolean(errors.resumeUrl)} aria-describedby="resume-hint" /><p id="resume-hint" className="mt-1 text-[11px] text-muted-foreground">{t('selectFileHint')} Make sure the hiring team can view it.</p>{errors.resumeUrl && <p className="mt-1 text-xs text-danger">{errors.resumeUrl}</p>}</div>
                <div><Label htmlFor="career-portfolioUrl">{t('portfolioUrl')}</Label><Input id="career-portfolioUrl" name="portfolioUrl" type="url" inputMode="url" placeholder="https://github.com/…" value={form.portfolioUrl} onChange={(event) => update('portfolioUrl', event.target.value)} aria-invalid={Boolean(errors.portfolioUrl)} />{errors.portfolioUrl && <p className="mt-1 text-xs text-danger">{errors.portfolioUrl}</p>}</div>
                <div><Label htmlFor="career-motivation">{t('whyJoin')}</Label><Textarea id="career-motivation" name="motivation" rows={5} value={form.motivation} onChange={(event) => update('motivation', event.target.value)} minLength={50} maxLength={3000} required aria-invalid={Boolean(errors.motivation)} aria-describedby="motivation-count" /><div className="mt-1 flex justify-between gap-3"><span className="text-[11px] text-muted-foreground">Minimum 50 characters</span><span id="motivation-count" className="text-[11px] text-muted-foreground">{form.motivation.length}/3000</span></div>{errors.motivation && <p className="mt-1 text-xs text-danger">{errors.motivation}</p>}</div>
                <div className="absolute -left-[10000px] top-auto h-p w-p overflow-hidden" aria-hidden="true"><label htmlFor="career-website">Website</label><Input id="career-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => update('website', event.target.value)} /></div>
                <div><label className="flex items-start gap-3 text-xs leading-5 text-muted-foreground"><input id="career-consent" name="consent" type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={form.consent} onChange={(event) => update('consent', event.target.checked)} required aria-invalid={Boolean(errors.consent)} />I agree to the use of my details to review this application, as described in the <Link to="/legal/privacy" className="font-bold text-primary underline">Privacy Policy</Link>.</label>{errors.consent && <p className="mt-1 text-xs text-danger">{errors.consent}</p>}</div>
                {submitError && <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{submitError}</p>}
                <Button type="submit" className="w-full" size="lg" disabled={submitting}>{submitting ? t('formSubmitting') : t('submitApplication')}<ArrowRight size={16} /></Button>
              </form>
            </>}
          </Card>
        </section>
      </div>
    </AppShell>
  );
}
