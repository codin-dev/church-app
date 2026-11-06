import { readFileSync } from 'fs';
import { join } from 'path';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The repositories and services under test talk to the throwaway database through this pool
const ACTOR = { id: 1, roles: ['pastor'], isAdmin: false };
const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ConfidentialLogRepository } from '../../repositories/ConfidentialLogRepository';
import { ConfidentialReaderRepository } from '../../repositories/ConfidentialReaderRepository';
import { MemberRepository } from '../../repositories/MemberRepository';
import { ServantTypeRepository } from '../../repositories/ServantTypeRepository';
import { ServantTypeService } from '../../services/ServantTypeService';
import { confidentialAccess } from '../../services/letterAccess';
import { MIGRATIONS, ThrowawayPostgres, binDir, mustRun } from '../../test/throwawayPostgres';
import { addAccount, addMember, addMembers, positionsOf } from './servantFixtures';

const MIGRATION_078 = readFileSync(join(MIGRATIONS, '078_servant_types.sql'), 'utf8');
const pg = new ThrowawayPostgres();

/** A copy of the database with every migration before 078; the code under test uses it too */
async function freshDb(): Promise<Client> {
  const { db, pool } = await pg.freshDb();
  holder.pool = pool;
  return db;
}

describe.skipIf(!binDir)('migration 078_servant_types', () => {
  beforeAll(() => pg.start('078'), 120000);
  afterAll(() => pg.stop());

  it('leaves the table empty on a database without accounts or positions', async () => {
    const db = await freshDb();
    expect((await db.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n).toBe(0);
    await db.query(MIGRATION_078);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM servant_types')).rows[0].n).toBe(0);
  });

  it('gives an install with accounts the usual types, in the usual order, men only', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    await db.query(MIGRATION_078);
    const { rows } = await db.query('SELECT * FROM servant_types ORDER BY sort_order');
    expect(rows.map(r => [r.name, r.sort_order])).toEqual([['Pastor', 1], ['Prezbiter', 2], ['Diacon', 3]]);
    expect(rows.every(r => r.requires_male)).toBe(true);
    expect(rows.map(r => [r.leads_church, r.signs_documents])).toEqual([[true, true], [false, false], [false, false]]);
    expect(rows[0]).not.toHaveProperty('reads_confidential');
  });

  it('trims positions and merges spellings that differ only by letter case', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    await addMembers(db, ['Pastor', '  pastor ', 'PASTOR', 'diacon', 'Soloist', 'soloist', 'soloist', 'SOLOIST ']);
    await db.query(MIGRATION_078);
    expect(await positionsOf(db)).toEqual([null, 'Pastor', 'Pastor', 'Pastor', 'Diacon', 'soloist', 'soloist', 'soloist', 'soloist']);
    const { rows } = await db.query('SELECT name, sort_order FROM servant_types ORDER BY sort_order');
    expect(rows).toEqual([
      { name: 'Pastor', sort_order: 1 }, { name: 'Prezbiter', sort_order: 2 },
      { name: 'Diacon', sort_order: 3 }, { name: 'soloist', sort_order: 4 },
    ]);
  });

  it('does not fail on positions it does not expect', async () => {
    const db = await freshDb();
    const long = 'x'.repeat(255);
    await addMembers(db, ['', '   ', '\t', null, 'Pastor Asistent', 'Cântăreț', 'cântăreț', 'Preot / Păstor', long, "O'Brien \"Elder\"", 'Slujitor;--']);
    await expect(db.query(MIGRATION_078)).resolves.toBeDefined();
    expect(await positionsOf(db)).toEqual([null, null, null, null, 'Pastor Asistent', 'Cântăreț', 'Cântăreț', 'Preot / Păstor', long, "O'Brien \"Elder\"", 'Slujitor;--']);
    // No accounts: only the positions in use became types, none of them with capabilities
    const { rows } = await db.query('SELECT leads_church, signs_documents FROM servant_types');
    expect(rows).toHaveLength(6);
    expect(rows.some(r => r.leads_church || r.signs_documents)).toBe(false);
  });

  it('keeps the same members as leaders, and after a rename too', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    const before = ['Pastor', ' PASTOR', 'Prezbiter', 'Diacon', 'Pastor Asistent', 'Pastorul', null];
    await addMembers(db, before);
    // The rule the code used before: the trimmed position is "pastor", whatever the letter case
    const wasLeader = [false, ...before.map(p => /^pastor$/i.test((p ?? '').trim()))];
    await db.query(MIGRATION_078);

    const leaders = async () => (await db.query(
      `SELECT COALESCE(st.leads_church, false) AS leads, COALESCE(st.signs_documents, false) AS signs
       FROM members m LEFT JOIN servant_types st ON st.name = m.church_position
       WHERE m.first_name LIKE 'M%' ORDER BY m.id`)).rows;

    let rows = await leaders();
    expect(rows.map(r => r.leads)).toEqual(wasLeader);
    expect(rows.map(r => r.signs)).toEqual(wasLeader);

    // Renaming the type renames it on every member (ON UPDATE CASCADE) and the capabilities stay
    await db.query(`UPDATE servant_types SET name = 'Preot' WHERE name = 'Pastor'`);
    expect(await positionsOf(db)).toEqual([null, 'Preot', 'Preot', 'Prezbiter', 'Diacon', 'Pastor Asistent', 'Pastorul', null]);
    rows = await leaders();
    expect(rows.map(r => r.leads)).toEqual(wasLeader);
    expect(rows.map(r => r.signs)).toEqual(wasLeader);
  });

  it('refuses an unknown position and a duplicate name in the database', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, 'Pastor'), []);
    await db.query(MIGRATION_078);
    await expect(db.query(`DELETE FROM servant_types WHERE name = 'Pastor'`)).rejects.toThrow(/foreign key/);
    await expect(db.query(`UPDATE members SET church_position = 'Necunoscut'`)).rejects.toThrow(/foreign key/);
    await expect(db.query(`INSERT INTO servant_types (name) VALUES ('pastor')`)).rejects.toThrow(/duplicate key/);
  });

  it('keeps the same readers of confidential letters before and after, and gives none by position', async () => {
    const db = await freshDb();
    const leader = await addMember(db, 'Pastor');
    const noRole = await addMember(db, 'pastor');
    const roleOnly = await addMember(db, null);
    const senior = await addMember(db, 'Prezbiter');
    const deacon = await addMember(db, 'Diacon');
    const accounts = {
      leader: await addAccount(db, leader, ['pastor', 'member']),
      noRole: await addAccount(db, noRole, ['member']),
      roleOnly: await addAccount(db, roleOnly, ['pastor']),
      senior: await addAccount(db, senior, ['senior_pastor']),
      deacon: await addAccount(db, deacon, ['member']),
    };
    const members = [leader, noRole, roleOnly, senior, deacon];

    const snapshot = async () => {
      const readers = new ConfidentialReaderRepository();
      const pastors = (await new ConfidentialLogRepository().pastors()).map(p => p.user_id).sort();
      const isPastor = await Promise.all(members.map(m => readers.memberIsPastor(m)));
      const access = await Promise.all(Object.values(accounts).map(async id => {
        const { rows } = await db.query(
          `SELECT ro.name FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id WHERE ur.user_id = $1`, [id]);
        return confidentialAccess({ id, roles: rows.map(r => r.name) });
      }));
      return { pastors, isPastor, access };
    };

    const before = await snapshot();
    await db.query(MIGRATION_078);
    const after = await snapshot();
    expect(after).toEqual(before);
    // Only the two accounts with the Pastor role read everything; holding the position adds nothing
    expect(after.pastors).toEqual([accounts.leader, accounts.roleOnly].sort());
    expect(after.isPastor).toEqual([true, false, true, false, false]);
    expect(after.access).toEqual(['full', 'none', 'full', 'none', 'none']);
  });

  it('orders servants by sort_order, then by name, in the real query', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    const zed = await addMember(db, 'Diacon'); const amy = await addMember(db, 'Diacon');
    await addMember(db, 'Pastor'); await addMember(db, 'Prezbiter'); await addMember(db, 'Cântăreț');
    await db.query(MIGRATION_078);
    await db.query(`UPDATE members SET last_name = 'Zed' WHERE id = $1`, [zed]);
    await db.query(`UPDATE members SET last_name = 'Amy' WHERE id = $1`, [amy]);
    // The church moves Cântăreț to the front
    await db.query(`UPDATE servant_types SET sort_order = 0 WHERE name = 'Cântăreț'`);
    // The database stops at 078 here; the query reads a later column of users
    await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS leader_role_pending boolean NOT NULL DEFAULT false');
    const servants = await new MemberRepository().findAllServants('pastor');
    expect(servants.map(s => s.church_position)).toEqual(['Cântăreț', 'Pastor', 'Prezbiter', 'Diacon', 'Diacon']);
    expect(servants.slice(3).map(s => s.last_name)).toEqual(['Amy', 'Zed']);
    expect((await new ServantTypeService().list()).map(t => t.name)).toEqual(['Cântăreț', 'Pastor', 'Prezbiter', 'Diacon']);
  });

  it('reads signs_documents in the real query, and only for active registered members', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    const leader = await addMember(db, 'Pastor');
    const gone = await addMember(db, 'Pastor', { deleted: true });
    const unregistered = await addMember(db, 'Pastor', { registered: false });
    const deacon = await addMember(db, 'Diacon');
    await db.query(MIGRATION_078);
    const repository = new ServantTypeRepository();
    expect(await Promise.all([leader, gone, unregistered, deacon].map(id => repository.memberCanBeSenior(id))))
      .toEqual([true, false, false, false]);
    // Renamed, the leader still signs
    await db.query(`UPDATE servant_types SET name = 'Preot' WHERE name = 'Pastor'`);
    expect(await repository.memberCanBeSenior(leader)).toBe(true);
    expect(await repository.seniorTypeNames()).toEqual(['Preot']);
  });

  it('deletes a type held only by deleted or unregistered members, and refuses one held by an active member', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    const gone = await addMember(db, 'Cântăreț', { deleted: true });
    const unregistered = await addMember(db, 'Cântăreț', { registered: false });
    const active = await addMember(db, 'Corist');
    await db.query(MIGRATION_078);
    const service = new ServantTypeService();
    const types = await service.list();
    const id = (name: string) => types.find(t => t.name === name)!.id;
    expect(types.find(t => t.name === 'Cântăreț')!.memberCount).toBe(0);
    expect(types.find(t => t.name === 'Corist')!.memberCount).toBe(1);

    await expect(service.delete(id('Corist'), ACTOR)).rejects.toThrow('este folosit de 1 slujitor');
    await service.delete(id('Cântăreț'), ACTOR);
    const { rows } = await db.query('SELECT id, church_position FROM members WHERE id = ANY($1)', [[gone, unregistered, active]]);
    expect(rows.find(r => r.id === gone).church_position).toBeNull();
    expect(rows.find(r => r.id === unregistered).church_position).toBeNull();
    expect(rows.find(r => r.id === active).church_position).toBe('Corist');
  });

  it('keeps a trace of every change to a type in the audit log', async () => {
    const db = await freshDb();
    await addAccount(db, await addMember(db, null), []);
    await db.query(MIGRATION_078);
    // The types the migration created are not logged as changes
    expect((await db.query(`SELECT COUNT(*)::int AS n FROM audit_log WHERE entity_type = 'servant_type'`)).rows[0].n).toBe(0);
    const service = new ServantTypeService();
    const created = await service.create({ name: 'Cântăreț', leadsChurch: false, signsDocuments: false, requiresMale: false }, ACTOR);
    await service.update(created.id, { name: 'Solist', leadsChurch: false, signsDocuments: true, requiresMale: false }, ACTOR);
    await service.delete(created.id, ACTOR);
    const { rows } = await db.query(`SELECT action, changes FROM audit_log WHERE entity_type = 'servant_type' ORDER BY id`);
    expect(rows.map(r => r.action)).toEqual(['created', 'updated', 'deleted']);
    expect(rows[1].changes.name).toEqual({ from: 'Cântăreț', to: 'Solist' });
  });
});

if (!binDir && mustRun) {
  describe('migration 078_servant_types', () => {
    it('needs PostgreSQL binaries (initdb, pg_ctl) because CI or REQUIRE_PG is set', () => {
      throw new Error('PostgreSQL binaries not found: install PostgreSQL or unset CI/REQUIRE_PG');
    });
  });
}
