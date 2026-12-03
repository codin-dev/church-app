import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { FamilyService } from '../FamilyService';

const pg = new ThrowawayPostgres();
let db: Client;
let actorId: number;
const families = new FamilyService();

const registered = async (first: string) => {
  const id = await insertMember(db, first);
  await db.query('UPDATE members SET is_registered_member = true WHERE id = $1', [id]);
  return id;
};

describe.skipIf(!binDir)('deleting a family', () => {
  beforeAll(async () => { await pg.start('091'); }, 120000);
  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    actorId = await insertUser(db, 'secretar@example.test', await insertMember(db, 'Secretar'));
  });
  afterAll(() => pg.stop());

  it('deletes a single-parent family whose only child cannot be removed, and keeps both people', async () => {
    const head = await registered('Ion');
    const child = await insertMember(db, 'Andrei');
    const family = await families.createFamilyWithRelationships('Familia Exemplu', head, undefined, [child], actorId);

    await expect(families.removeFamilyMember(family.id, child, actorId))
      .rejects.toThrow('Familia trebuie să conțină cel puțin un soț/soție sau un copil');

    await families.deleteFamily(family.id, actorId);

    expect((await db.query('SELECT 1 FROM families WHERE id = $1', [family.id])).rowCount).toBe(0);
    expect((await db.query('SELECT 1 FROM family_relationships WHERE family_id = $1', [family.id])).rowCount).toBe(0);
    const people = await db.query(
      'SELECT id, deleted FROM members WHERE id = ANY($1::int[]) ORDER BY id', [[head, child]]);
    expect(people.rows).toEqual([{ id: head, deleted: false }, { id: child, deleted: false }]);
  });

  it('deletes a family of two spouses and keeps both members', async () => {
    const head = await registered('Ion');
    const wife = await registered('Maria');
    const family = await families.createFamilyWithRelationships('Familia Exemplu', head, wife, [], actorId);

    await families.deleteFamily(family.id, actorId);

    expect((await db.query('SELECT 1 FROM family_relationships WHERE family_id = $1', [family.id])).rowCount).toBe(0);
    const people = await db.query('SELECT deleted FROM members WHERE id = ANY($1::int[])', [[head, wife]]);
    expect(people.rows).toEqual([{ deleted: false }, { deleted: false }]);
  });

  it('still answers not found for a family that does not exist', async () => {
    await expect(families.deleteFamily(999999, actorId)).rejects.toThrow('Familia nu a fost găsită');
  });
});
