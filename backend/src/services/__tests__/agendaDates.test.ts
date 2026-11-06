import { describe, expect, it } from 'vitest';
import { addDays, formatWhen, localNow, localToUtc, reminderAlreadyCovered } from '../agendaDates';

describe('agendaDates', () => {
  it('reads the Romanian day and hour, past midnight UTC included', () => {
    expect(localNow(new Date('2026-10-28T22:30:00Z'))).toEqual({ date: '2026-10-29', hour: 0 });
  });

  it('turns local times into UTC in summer and winter', () => {
    expect(localToUtc('2026-07-15', '15:00').toISOString()).toBe('2026-07-15T12:00:00.000Z');
    expect(localToUtc('2026-11-15', '15:00').toISOString()).toBe('2026-11-15T13:00:00.000Z');
  });

  it('adds days across months', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
  });

  it('skips the reminder for today, and for tomorrow once reminders went out', () => {
    const afternoon = new Date('2026-10-28T12:00:00Z'); // 14:00 in Romania
    const evening = new Date('2026-10-28T17:00:00Z'); // 19:00 in Romania
    expect(reminderAlreadyCovered('2026-10-28', afternoon)).toBe(true);
    expect(reminderAlreadyCovered('2026-10-29', afternoon)).toBe(false);
    expect(reminderAlreadyCovered('2026-10-29', evening)).toBe(true);
    expect(reminderAlreadyCovered('2026-10-30', evening)).toBe(false);
  });

  it('writes the day in Romanian', () => {
    expect(formatWhen('2026-11-14', '15:00:00')).toBe('sâmbătă, 14 noiembrie, ora 15:00');
    expect(formatWhen('2026-11-14', null)).toBe('sâmbătă, 14 noiembrie');
  });
});
