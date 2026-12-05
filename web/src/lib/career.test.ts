import { describe, expect, it } from 'vitest';
import { careerApplicationSchema } from './career';

const validApplication = {
  name: 'Asha Rao',
  email: 'ASHA@example.com',
  resumeUrl: 'https://example.com/resume.pdf',
  portfolioUrl: '',
  motivation: 'I want to build accessible products that solve real transportation problems for people in Bengaluru.',
  consent: true,
  website: '',
};

describe('careerApplicationSchema', () => {
  it('normalizes and accepts a complete application', () => {
    const parsed = careerApplicationSchema.parse(validApplication);
    expect(parsed.email).toBe('asha@example.com');
    expect(parsed.portfolioUrl).toBe('');
  });

  it('rejects insecure links, short motivation, missing consent, and bot submissions', () => {
    expect(careerApplicationSchema.safeParse({ ...validApplication, resumeUrl: 'http://example.com/cv' }).success).toBe(false);
    expect(careerApplicationSchema.safeParse({ ...validApplication, motivation: 'Too short' }).success).toBe(false);
    expect(careerApplicationSchema.safeParse({ ...validApplication, consent: false }).success).toBe(false);
    expect(careerApplicationSchema.safeParse({ ...validApplication, website: 'spam' }).success).toBe(false);
  });
});
