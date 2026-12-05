import { describe, expect, it } from 'vitest';
import { availabilityWindow, toLocalInputValue } from './inventory';

describe('inventory time handling', () => {
  it('formats local datetime inputs without UTC shifting', () => {
    const date = new Date(2026, 11, 5, 15, 30);
    expect(toLocalInputValue(date)).toBe('2026-12-05T15:30');
  });

  it('rejects invalid, past, and excessively distant windows', () => {
    expect(availabilityWindow('not-a-date')).toBeNull();
    expect(availabilityWindow(new Date(Date.now() - 60 * 60_000).toISOString())).toBeNull();
    expect(availabilityWindow(new Date(Date.now() + 40 * 24 * 60 * 60_000).toISOString())).toBeNull();
  });

  it('returns a one-hour future window in ISO form', () => {
    const start = new Date(Date.now() + 60 * 60_000);
    const window = availabilityWindow(start.toISOString());
    expect(window?.start).toBe(start.toISOString());
    expect(new Date(window!.end).getTime() - start.getTime()).toBe(3_600_000);
  });
});
