import { describe, expect, it } from 'vitest';
import { formatRegistryNumber, registryDateFor } from '../registryDate';

describe('registryDateFor', () => {
  it('keeps the old year until midnight in Bucharest', () => {
    expect(registryDateFor(new Date('2026-12-31T21:30:00Z'))).toEqual({ year: 2026, date: '2026-12-31' });
  });

  it('rolls over to the new year at Bucharest midnight', () => {
    expect(registryDateFor(new Date('2026-12-31T22:30:00Z'))).toEqual({ year: 2027, date: '2027-01-01' });
  });
});

describe('formatRegistryNumber', () => {
  it('formats number and date', () => {
    expect(formatRegistryNumber(147, '2026-10-22')).toBe('Nr. 147 / 22.10.2026');
  });
});
