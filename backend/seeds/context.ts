import type { PoolClient } from 'pg';
import { Rng } from './rng';

export const SEED_VALUE = 20261016;

export interface SeedContext {
  /** Client `pg` aflat într-o tranzacție deschisă de `reset.ts`. */
  client: PoolClient;
  rng: Rng;
  /** Ziua rulării, la miezul nopții (ora locală). Datele se calculează relativ la ea. */
  today: Date;
  /** Id-urile create de modulele anterioare, pe domeniu (ex. `ids.members`). */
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
