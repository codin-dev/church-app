import { describe, it, expect } from 'vitest';
import { Rng, mulberry32 } from '../rng';

describe('Rng', () => {
  it('produce aceleași primele 20 de valori pentru același seed', () => {
    const a = new Rng(20261016);
    const b = new Rng(20261016);
    const first = Array.from({ length: 20 }, () => a.next());
    const second = Array.from({ length: 20 }, () => b.next());
    expect(first).toEqual(second);
  });

  it('seed-uri diferite dau secvențe diferite', () => {
    const a = Array.from({ length: 5 }, ((r) => () => r.next())(new Rng(1)));
    const b = Array.from({ length: 5 }, ((r) => () => r.next())(new Rng(2)));
    expect(a).not.toEqual(b);
  });

  it('mulberry32 returnează valori în [0, 1)', () => {
    const next = mulberry32(20261016);
    for (let i = 0; i < 1000; i++) {
      const v = next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int(1, 6) rămâne în interval pe 1.000 de extrageri și atinge ambele capete', () => {
    const rng = new Rng(20261016);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const v = rng.int(1, 6);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });

  it('shuffle păstrează elementele și nu modifică intrarea', () => {
    const rng = new Rng(7);
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = rng.shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...out].sort()).toEqual(input);
  });

  it('pick și chance sunt deterministe', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    expect(a.pick(['x', 'y', 'z'])).toBe(b.pick(['x', 'y', 'z']));
    expect(a.chance(0.5)).toBe(b.chance(0.5));
  });

  it('daysAgo returnează o dată cu 1..N zile în urmă față de referință', () => {
    const ref = new Date(2026, 9, 16);
    const rng = new Rng(3);
    for (let i = 0; i < 100; i++) {
      const d = rng.daysAgo(ref, 10, 20);
      const diff = Math.round((ref.getTime() - d.getTime()) / 86400000);
      expect(diff).toBeGreaterThanOrEqual(10);
      expect(diff).toBeLessThanOrEqual(20);
    }
  });
});
