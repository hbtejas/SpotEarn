import { describe, expect, it } from 'vitest';
import { classifySupabaseError } from './supabase-errors';

describe('classifySupabaseError', () => {
  it('recognizes missing schema and functions', () => {
    expect(classifySupabaseError({ code: 'PGRST202', message: 'Could not find the function public.available_spots' }).kind).toBe('schema');
    expect(classifySupabaseError({ code: 'PGRST205', message: "Could not find the table 'public.public_spots' in the schema cache" }).kind).toBe('schema');
    expect(classifySupabaseError(new Error('Requested function was not found in the schema cache')).kind).toBe('schema');
  });

  it('recognizes access, network, and configuration failures', () => {
    expect(classifySupabaseError({ code: '42501', message: 'permission denied for view public_spots' }).kind).toBe('access');
    expect(classifySupabaseError({ code: 'PGRST301', message: 'JWT expired' }).kind).toBe('access');
    expect(classifySupabaseError(new TypeError('Failed to fetch')).kind).toBe('network');
    expect(classifySupabaseError(null, 'Supabase URL and publishable key are required.').kind).toBe('config');
  });

  it('does not label unknown failures as missing migrations', () => {
    expect(classifySupabaseError({ code: 'XX000', message: 'Internal server error' }).kind).toBe('generic');
  });
});
