import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { DashboardService } from '../DashboardService';

const pg = new ThrowawayPostgres();
let db: Client;

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  const member = (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member)
     VALUES ('Ana', 'Florescu', 'Florescu Ana', '1985-03-01', 'F', true) RETURNING id`
  )).rows[0].id;
  await db.query(
    `INSERT INTO users (email, password, member_id, is_active, approval_status, claim_channel, claim_contact, claim_requested_at)
     VALUES ('ana@example.ro', 'x', $1, false, 'pending', 'email', 'ana@example.ro', '2026-11-16T09:00:00Z')`,
    [member]
  );
  await db.query(`INSERT INTO users (email, password, is_active) VALUES ('alt@example.ro', 'x', true)`);
}

describe.skipIf(!binDir)('DashboardService and activation requests', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('counts pending activation requests', async () => {
    await fixture();
    expect((await new DashboardService().getStatistics()).pendingAccountClaims).toBe(1);
  });

  it('lists a pending activation request in the recent activity', async () => {
    await fixture();
    const activity = await new DashboardService().getRecentActivity(5);
    expect(activity).toEqual([
      expect.objectContaining({ type: 'account_claim', description: 'Activare cont: Florescu Ana' }),
    ]);
  });
});
