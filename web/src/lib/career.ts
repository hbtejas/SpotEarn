import { z } from 'zod';

const secureUrl = z.string().trim().max(2048).url().refine((value) => {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}, 'Enter a valid HTTPS link.');

export const careerApplicationSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
  resumeUrl: secureUrl,
  portfolioUrl: z.union([z.literal(''), secureUrl]),
  motivation: z.string().trim().min(50, 'Please write at least 50 characters.').max(3000),
  consent: z.literal(true, { error: 'Please accept the application privacy notice.' }),
  website: z.string().max(0).optional().default(''),
});

export type CareerApplication = z.infer<typeof careerApplicationSchema>;

export async function submitCareerApplication(application: CareerApplication, submit: (input: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>) {
  const result = await submit({
    p_name: application.name,
    p_email: application.email,
    p_resume_url: application.resumeUrl,
    p_portfolio_url: application.portfolioUrl || null,
    p_motivation: application.motivation,
    p_consent: application.consent,
    p_website: application.website,
  });
  if (result.error) throw result.error;
  return result.data;
}
