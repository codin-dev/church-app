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
import { FamilySpouseNameService, cleanSpouseName } from '../FamilySpouseNameService';
import { FamilyRelationshipRepository } from '../../repositories/FamilyRelationshipRepository';
import { ValidationError } from '../../utils/errors';

const pg = new ThrowawayPostgres();
let db: Client;
let actorId: number;
const families = new FamilyService();
const spouseNames = new FamilySpouseNameService();
const relationships = new FamilyRelationshipRepository();

const registered = async (first: string, gender: 'M' | 'F' = 'M') => {
  const id = await insertMember(db, first);
  await db.query('UPDATE members SET is_registered_member = true, gender = $2 WHERE id = $1', [id, gender]);
  return id;
};

const spouseRows = async (familyId: number) => (await db.query(
  `SELECT member_id, related_member_id, non_member_spouse_name FROM family_relationships
   WHERE family_id = $1 AND relationship_type = 'spouse' ORDER BY id`, [familyId])).rows;

describe('cleanSpouseName', () => {
  it('trims and collapses spaces, and treats blank as no name', () => {
    expect(cleanSpouseName('  Maria   Exemplu ')).toBe('Maria Exemplu');
    expect(cleanSpouseName('   ')).toBeNull();
    expect(cleanSpouseName(undefined)).toBeNull();
    expect(cleanSpouseName(null)).toBeNull();
  });

  it('refuses a name longer than the column', () => {
    expect(() => cleanSpouseName('x'.repeat(256))).toThrow('Numele soțului/soției poate avea cel mult 255 de caractere');
  });
});

describe.skipIf(!binDir)('non-member spouse of the head of household', () => {
  beforeAll(async () => { await pg.start('091'); }, 120000);
  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    actorId = await insertUser(db, 'secretar@example.test', await insertMember(db, 'Secretar'));
  });
  afterAll(() => pg.stop());

  it('keeps the spouse name when the family is created with a child and no member spouse', async () => {
    const head = await registered('Ion');
    const child = await insertMember(db, 'Andrei');
    const family = await families.createFamilyWithRelationships('Familia Exemplu', head, undefined, [child], actorId, ' Maria  Exemplu ');

    expect(await spouseRows(family.id)).toEqual([
      { member_id: head, related_member_id: null, non_member_spouse_name: 'Maria Exemplu' },
    ]);
    expect(await relationships.getSpouseNameOfMember(head)).toBe('Maria Exemplu');
  });

  it('ignores the name when a member spouse is chosen', async () => {
    const head = await registered('Ion');
    const wife = await registered('Maria', 'F');
    const family = await families.createFamilyWithRelationships('Familia Exemplu', head, wife, [], actorId, 'Altcineva');

    const rows = await spouseRows(family.id);
    expect(rows.every(row => row.non_member_spouse_name === null)).toBe(true);
    expect(rows).toHaveLength(2);
  });

  it('edits and clears the name, but never leaves the family empty', async () => {
    const head = await registered('Ion');
    const child = await insertMember(db, 'Andrei');
    const family = await families.createFamilyWithRelationships('Familia Exemplu', head, undefined, [child], actorId);

    await spouseNames.setNonMemberSpouseName(family.id, 'Maria Exemplu', actorId);
    await spouseNames.setNonMemberSpouseName(family.id, 'Maria Ionescu', actorId);
    expect(await spouseRows(family.id)).toEqual([
      { member_id: head, related_member_id: null, non_member_spouse_name: 'Maria Ionescu' },
    ]);

    await spouseNames.setNonMemberSpouseName(family.id, '  ', actorId);
    expect(await spouseRows(family.id)).toEqual([]);

    // Without the child, the name is all that keeps the family valid
    await db.query(`DELETE FROM family_relationships WHERE family_id = $1 AND relationship_type <> 'spouse'`, [family.id]);
    await spouseNames.setNonMemberSpouseName(family.id, 'Maria Exemplu', actorId);
    await expect(spouseNames.setNonMemberSpouseName(family.id, '', actorId))
      .rejects.toThrow('Numele nu poate fi șters. Familia trebuie să conțină cel puțin un soț/soție sau un copil.');
    expect(await spouseRows(family.id)).toHaveLength(1);
  });

  it('refuses a name when the spouse is already a member, and drops it when a member spouse is added', async () => {
    const head = await registered('Ion');
    const child = await insertMember(db, 'Andrei');
    const wife = await registered('Maria', 'F');
    const family = await families.createFamilyWithRelationships('Familia Exemplu', head, undefined, [child], actorId, 'Maria Exemplu');

    await families.addFamilyMember(family.id, wife, 'spouse', head, actorId);
    const rows = await spouseRows(family.id);
    expect(rows.map(row => row.non_member_spouse_name)).toEqual([null, null]);

    await expect(spouseNames.setNonMemberSpouseName(family.id, 'Altcineva', actorId))
      .rejects.toThrow(new ValidationError('Soțul/soția capului de familie este deja membru în familie'));
  });
});
