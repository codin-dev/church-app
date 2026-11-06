import { StageProgress, StageProgressInput, Threshold } from '../types/projects';

const SCALE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5];

/** First `count` round values (1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5 x 10^n, n >= 3) strictly above `floor`. */
export function niceThresholdsAbove(floor: number, count: number): number[] {
  const result: number[] = [];
  for (let exp = 3; result.length < count; exp++) {
    for (const m of SCALE) {
      const value = Math.round(m * 10 ** exp);
      if (value > floor) {
        result.push(value);
        if (result.length === count) break;
      }
    }
  }
  return result;
}

function buildThresholds(stage: StageProgressInput, raised: number): Threshold[] {
  const defined: Threshold[] = [...stage.thresholds]
    .sort((a, b) => a.amount - b.amount)
    .map((t) => ({ amount: t.amount, label: t.label, auto: false }));
  if (!stage.autoThresholds) return defined;

  const floor = defined.length ? defined[defined.length - 1].amount : 0;
  const pendingDefined = defined.filter((t) => t.amount > raised).length;
  let count = 2;
  let autos = niceThresholdsAbove(floor, count);
  while (pendingDefined + autos.filter((a) => a > raised).length < 2) {
    count *= 2;
    autos = niceThresholdsAbove(floor, count);
  }
  return [...defined, ...autos.map((amount) => ({ amount, label: null, auto: true }))];
}

export function computeStageProgress(stage: StageProgressInput, raised: number): StageProgress {
  // A non-finite sum would make the automatic thresholds loop forever.
  if (!Number.isFinite(raised)) throw new Error('Suma strânsă trebuie să fie un număr finit.');
  if (stage.targetMode === 'none') return { mode: 'none', raised };

  if (stage.targetMode === 'fixed') {
    if (!stage.targetAmount) throw new Error('Țintă fixă fără sumă');
    const target = stage.targetAmount;
    return {
      mode: 'fixed',
      raised,
      target,
      remaining: Math.max(0, target - raised),
      pct: Math.min(100, Math.round((raised / target) * 100)),
      reached: raised >= target,
    };
  }

  const all = buildThresholds(stage, raised);
  const reached = all.filter((t) => t.amount <= raised);
  const upcoming = all.filter((t) => t.amount > raised);
  const next = upcoming[0] ?? null;
  const after = upcoming[1] ?? null;
  const prevAmount = reached.length ? reached[reached.length - 1].amount : 0;
  return {
    mode: 'open',
    raised,
    next,
    after,
    reachedThresholds: reached.slice(-2),
    remainingToNext: next ? next.amount - raised : null,
    pctToNext: next ? Math.round(((raised - prevAmount) / (next.amount - prevAmount)) * 100) : null,
  };
}
