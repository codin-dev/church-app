import { describe, it, expect } from 'vitest';
import type { PoolClient } from 'pg';
import { Rng } from '../rng';
import { SEED_VALUE, type SeedContext } from '../context';
import { ministryModule } from '../modules/ministry';
import { ACCOUNT_INDEX } from '../accounts';

function fakeClient(): PoolClient {
  const men = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map(id => ({ id, birth_date: new Date(1970, 0, 1) }));
  return {
    async query(sql: string) {
      if (sql.includes('FROM ministry_roles')) {
        return { rows: [{ id: 1, name: 'Predică' }, { id: 2, name: 'Indemn' }] };
      }
      if (sql.includes('FROM members')) return { rows: men };
      return { rows: [] };
    },
  } as unknown as PoolClient;
}

describe('ministryModule', () => {
  it('publică ids.ministryRoles (crescător, nevid) și ids.servants', async () => {
    const ids: Record<string, number[]> = { testAccountMembers: [] };
    ids.testAccountMembers[ACCOUNT_INDEX.pastor] = 10;
    const ctx: SeedContext = {
      client: fakeClient(), rng: new Rng(SEED_VALUE), today: new Date(2026, 9, 16), ids, log: () => undefined,
    };
    await ministryModule.run(ctx);
    expect(ids.ministryRoles).toEqual([1, 2]);
    expect(ids.servants).toContain(10);
  });
});
