import type { Rng } from './rng';

/**
 * Splits `total` exactly into `parts` positive sums, multiples of `step`. The weights are random (deterministic through `rng`);
 * the last sum takes the remainder, so the final sum is always `total`. `total` must be a multiple of `step`.
 */
export function splitAmount(rng: Rng, total: number, parts: number, step: number, weights?: number[]): number[] {
  if (total % step !== 0 || total < parts * step) throw new Error(`splitAmount: ${total} nu se împarte în ${parts} multipli de ${step}`);
  const w = weights ?? Array.from({ length: parts }, () => 0.4 + rng.next() * 1.2);
  const sum = w.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  let used = 0;
  for (let i = 0; i < parts - 1; i++) {
    const share = Math.floor((total * 0.9 * w[i]) / sum / step) * step;
    const amount = Math.max(step, share);
    out.push(amount);
    used += amount;
  }
  const rest = total - used;
  if (rest < step) throw new Error('splitAmount: restul a ieșit sub pas');
  out.push(rest);
  return out;
}
