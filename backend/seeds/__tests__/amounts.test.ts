import { describe, it, expect } from 'vitest';
import { Rng } from '../rng';
import { splitAmount } from '../amounts';

describe('splitAmount', () => {
  it('împarte exact totalul în sume pozitive, multipli de pas', () => {
    const parts = splitAmount(new Rng(1), 38450, 30, 50);
    expect(parts).toHaveLength(30);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(38450);
    for (const p of parts) {
      expect(p).toBeGreaterThan(0);
      expect(p % 50).toBe(0);
    }
  });

  it('este determinist', () => {
    expect(splitAmount(new Rng(7), 12500, 10, 500)).toEqual(splitAmount(new Rng(7), 12500, 10, 500));
  });

  it('refuză un total care nu se împarte', () => {
    expect(() => splitAmount(new Rng(1), 120, 5, 50)).toThrow();
  });
});
