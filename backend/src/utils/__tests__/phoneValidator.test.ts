import { describe, expect, it } from 'vitest';
import { normalizePhoneNumber } from '../phoneValidator';

describe('normalizePhoneNumber', () => {
  it.each([
    ['0712 345 678', '+40712345678'],
    ['+40 (712) 345-678', '+40712345678'],
    ['+1 (415) 555-2671', '+14155552671'],
    ['0044 20 7946 0958', '+442079460958'],
    ['447911123456', '+447911123456'],
  ])('normalizes %s to E.164', (input, expected) => {
    expect(normalizePhoneNumber(input)).toBe(expected);
  });

  it.each(['', '123', '+0 712345678', '+1234567890123456', '+1 415 555 CALL'])(
    'rejects invalid phone number %s',
    input => {
      expect(normalizePhoneNumber(input)).toBeNull();
    }
  );
});
