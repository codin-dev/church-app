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
import { insertMember, insertUser } from '../../test/pgFixtures';
import { DiagnosticsService } from '../DiagnosticsService';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('merging duplicate members', () => {
  beforeAll(async () => {
    await pg.start('088');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  }, 120000);
  afterAll(() => pg.stop());

  it('keeps every tag of both records on the kept member, once', async () => {
    const actor = await insertUser(db, 'secretar@example.test', null);
    const keep = await insertMember(db, 'Ana');
    const remove = await insertMember(db, 'Ana');
    const [a, b] = (await db.query(
      `INSERT INTO member_tags (name, name_key) VALUES ('A', 'a'), ('B', 'b') RETURNING id`)).rows.map(r => r.id);
    await db.query('INSERT INTO member_tag_assignments (member_id, tag_id) VALUES ($1, $3), ($2, $3), ($2, $4)', [keep, remove, a, b]);

    await new DiagnosticsService().mergeMembers(keep, remove, actor);

    const tags = (await db.query('SELECT member_id, tag_id FROM member_tag_assignments ORDER BY tag_id')).rows;
    expect(tags).toEqual([{ member_id: keep, tag_id: a }, { member_id: keep, tag_id: b }]);
  });
});
