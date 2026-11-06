import { describe, expect, it } from 'vitest';
import { todayInBucharest } from '../bucharestDate';

describe('todayInBucharest', () => {
  it('is already the next day in Bucharest at 22:30 UTC (summer, UTC+3)', () => {
    expect(todayInBucharest(new Date('2026-10-15T22:30:00Z'))).toBe('2026-10-16');
  });

  it('is already the next day in Bucharest at 22:30 UTC (winter, UTC+2)', () => {
    expect(todayInBucharest(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
  });

  it('is still the same day earlier in the evening', () => {
    expect(todayInBucharest(new Date('2026-10-15T20:30:00Z'))).toBe('2026-10-15');
  });
});
