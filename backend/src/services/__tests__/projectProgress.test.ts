import { describe, expect, it } from 'vitest';
import { computeStageProgress, niceThresholdsAbove } from '../projectProgress';

describe('niceThresholdsAbove', () => {
  it('starts at 1.000 lei', () => expect(niceThresholdsAbove(0, 3)).toEqual([1000, 1500, 2000]));
  it('skips values not above the floor', () => expect(niceThresholdsAbove(10000, 2)).toEqual([15000, 20000]));
  it('crosses magnitudes', () => expect(niceThresholdsAbove(7500, 2)).toEqual([10000, 15000]));
});

describe('computeStageProgress — fixed', () => {
  const fixed = { targetMode: 'fixed', targetAmount: 60000, autoThresholds: false, thresholds: [] } as const;
  it('rounds the percentage', () =>
    expect(computeStageProgress(fixed, 38450)).toEqual({ mode: 'fixed', raised: 38450, target: 60000, remaining: 21550, pct: 64, reached: false }));
  it('caps over-target at 100 % with nothing remaining', () =>
    expect(computeStageProgress(fixed, 62000)).toMatchObject({ pct: 100, remaining: 0, reached: true }));
  it('treats exactly the target as reached', () =>
    expect(computeStageProgress(fixed, 60000)).toMatchObject({ pct: 100, remaining: 0, reached: true }));
  it('handles nothing raised', () =>
    expect(computeStageProgress(fixed, 0)).toMatchObject({ pct: 0, remaining: 60000, reached: false }));
  it('throws on a fixed target without an amount', () =>
    expect(() => computeStageProgress({ ...fixed, targetAmount: null }, 10)).toThrow('Țintă fixă fără sumă'));
});

describe('computeStageProgress — open', () => {
  const t = [{ amount: 10000, label: 'Acoperiș' }, { amount: 25000, label: 'Paturi' }, { amount: 40000, label: 'Bucătărie' }];
  const open = (auto: boolean) => ({ targetMode: 'open', targetAmount: null, autoThresholds: auto, thresholds: t }) as const;
  it('points at the next defined threshold', () =>
    expect(computeStageProgress(open(true), 17800)).toMatchObject({
      next: { amount: 25000, label: 'Paturi', auto: false }, after: { amount: 40000, label: 'Bucătărie', auto: false },
      reachedThresholds: [{ amount: 10000, label: 'Acoperiș', auto: false }], remainingToNext: 7200, pctToNext: 52 }));
  it('a threshold exactly reached counts as reached', () =>
    expect(computeStageProgress(open(true), 25000)).toMatchObject({ next: { amount: 40000 } }));
  it('continues with automatic round numbers after the last threshold', () =>
    expect(computeStageProgress(open(true), 41000)).toMatchObject({
      next: { amount: 50000, label: null, auto: true }, after: { amount: 60000, label: null, auto: true } }));
  it('stops after the last threshold without auto', () =>
    expect(computeStageProgress(open(false), 41000)).toMatchObject({ next: null, after: null, remainingToNext: null, pctToNext: null }));
  it('keeps only the last two reached thresholds', () =>
    expect((computeStageProgress(open(true), 41000) as any).reachedThresholds.map((x: any) => x.amount)).toEqual([25000, 40000]));
  it('uses only automatic thresholds when none are defined', () =>
    expect(computeStageProgress({ ...open(true), thresholds: [] }, 12300)).toMatchObject({
      next: { amount: 15000, auto: true }, after: { amount: 20000, auto: true }, remainingToNext: 2700 }));
  it('sorts thresholds given out of order', () =>
    expect(computeStageProgress({ ...open(false), thresholds: [t[2], t[0], t[1]] }, 17800)).toMatchObject({ next: { amount: 25000 } }));
});

it('none mode returns only the amount', () =>
  expect(computeStageProgress({ targetMode: 'none', targetAmount: null, autoThresholds: false, thresholds: [] }, 900))
    .toEqual({ mode: 'none', raised: 900 }));

describe('computeStageProgress — invalid input', () => {
  const open = { targetMode: 'open', targetAmount: null, autoThresholds: true, thresholds: [] } as const;
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('throws a clear error for raised = %s', raised => {
    expect(() => computeStageProgress(open, raised)).toThrow('Suma strânsă trebuie să fie un număr finit.');
  });
});
