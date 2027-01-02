import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: { query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args) },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember } from '../../test/pgFixtures';
import { MemberRepository } from '../MemberRepository';

const pg = new ThrowawayPostgres();
const repo = new MemberRepository();
let db: Client;
let active: number, activeRelative: number, transfer: number, excluded: number, deceased: number, manual: number, deleted: number;
const pagination = { page: 1, limit: 50 };

describe.skipIf(!binDir)('member lists behind the dashboard counts', () => {
  beforeAll(async () => {
    await pg.start('088');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    [active, activeRelative, transfer, excluded, deceased, manual, deleted] = await Promise.all(
      ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf'].map(name => insertMember(db, name)),
    );
    await db.query("UPDATE members SET is_registered_member = true WHERE id = $1", [active]);
    await db.query("UPDATE members SET is_registered_member = false WHERE id = $1", [activeRelative]);
    for (const [id, status, registered] of [
      [transfer, 'transfer', true], [excluded, 'excluded', true], [deceased, 'deceased', true],
      [manual, 'manual', false], [deleted, 'manual', true],
    ]) {
      await db.query('UPDATE members SET member_status = $2, is_registered_member = $3 WHERE id = $1', [id, status, registered]);
    }
    await db.query('UPDATE members SET deleted = true WHERE id = $1', [deleted]);
  }, 120000);

  afterAll(() => pg.stop());

  it('returns all non-deleted inactive people, including inactive dependents, with the correct total', async () => {
    const result = await repo.findAll({ memberStatus: 'inactive' }, pagination);
    expect(result.total).toBe(4);
    expect(result.members.map(member => member.id).sort()).toEqual([transfer, excluded, deceased, manual].sort());
    const paged = await repo.findAll({ memberStatus: 'inactive' }, { page: 2, limit: 2 });
    expect(paged.total).toBe(4);
    expect(paged.members).toHaveLength(2);
  });

  it('keeps the active, registered and dependent filters separate', async () => {
    expect((await repo.findAll({ isRegistered: true, memberStatus: 'active' }, pagination)).members.map(member => member.id)).toEqual([active]);
    expect((await repo.findAll({ isRegistered: false, memberStatus: 'active' }, pagination)).members.map(member => member.id)).toEqual([activeRelative]);
    expect((await repo.findAll({ memberStatus: 'inactive', isRegistered: false }, pagination)).members.map(member => member.id)).toEqual([manual]);
  });
});
