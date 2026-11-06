import type { PoolClient } from 'pg';
import { Rng } from './rng';

export const SEED_VALUE = 20261016;

export interface SeedContext {
  /** `pg` client inside a transaction opened by `reset.ts`. */
  client: PoolClient;
  rng: Rng;
  /** The day of the run, at midnight (local time). Dates are computed relative to it. */
  today: Date;
  /** Ids created by earlier modules, per area (e.g. `ids.members`). */
  ids: Record<string, number[]>;
  log(msg: string): void;
}

export interface SeedModule {
  name: string;
  run(ctx: SeedContext): Promise<void>;
}

export function createContext(client: PoolClient, now: Date = new Date()): SeedContext {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    client,
    rng: new Rng(SEED_VALUE),
    today,
    ids: {},
    log: (msg: string) => console.log(`   ${msg}`),
  };
}
