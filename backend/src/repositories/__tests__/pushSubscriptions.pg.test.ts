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
import { insertUser } from '../../test/pgFixtures';
import { PushSubscriptionRepository } from '../PushSubscriptionRepository';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('PushSubscriptionRepository and the push choice', () => {
  beforeAll(async () => {
    await pg.start('087');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  }, 120000);
  afterAll(() => pg.stop());

  it('leaves out the devices of an account that turned push off, without deleting them', async () => {
    const on = await insertUser(db, 'on@example.test', null);
    const off = await insertUser(db, 'off@example.test', null);
    await db.query('UPDATE users SET notify_push = false WHERE id = $1', [off]);
    for (const user of [on, off]) {
      await db.query(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, 'k', 'a')`, [user, `https://push.example.test/${user}`]);
    }
    const found = await new PushSubscriptionRepository().findByUserIds([on, off]);
    expect(found.map(s => s.user_id)).toEqual([on]);
    expect((await db.query('SELECT count(*)::int AS n FROM push_subscriptions')).rows[0].n).toBe(2);
  });
});
