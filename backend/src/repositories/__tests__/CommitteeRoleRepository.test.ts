import { readFileSync } from 'fs';
import { join } from 'path';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir, mustRun } from '../../test/throwawayPostgres';

// The repositories and services under test talk to the throwaway database through this pool
const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { CommitteeRepository } from '../CommitteeRepository';
import { CommitteeRoleRepository } from '../CommitteeRoleRepository';
import { CommitteeRoleService, keyFromLabel } from '../../services/CommitteeRoleService';
import { CommitteeService } from '../../services/CommitteeService';

const MIGRATION_079 = readFileSync(join(MIGRATIONS, '079_committee_roles.sql'), 'utf8');
const pg = new ThrowawayPostgres();
let counter = 0;

/** A copy of the database with every migration before 079; the code under test uses it too */
async function freshDb(): Promise<Client> {
  const { db, pool } = await pg.freshDb();
  holder.pool = pool;
  return db;
}

async function addMember(db: Client, lastName = 'Test'): Promise<number> {
  const n = ++counter;
  const { rows } = await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender)
     VALUES ($1::text, $2::text, $1::text || ' ' || $2::text, '1970-01-01', 'M') RETURNING id`, [`M${n}`, lastName]);
  return rows[0].id;
}

async function addCommittee(db: Client, name = 'Comitet'): Promise<number> {
  const { rows } = await db.query(
    `INSERT INTO committees (name, version, start_date, status) VALUES ($1, 1, '2024-01-01', 'active') RETURNING id`, [name]);
  return rows[0].id;
}

const addToCommittee = (db: Client, committeeId: number, memberId: number, role: string) =>
  db.query('INSERT INTO committee_members (committee_id, member_id, role) VALUES ($1, $2, $3)', [committeeId, memberId, role]);

const rolesOf = async (db: Client) =>
  (await db.query('SELECT member_id, role FROM committee_members ORDER BY member_id')).rows.map(r => [r.member_id, r.role]);

describe.skipIf(!binDir)('committee roles', () => {
  beforeAll(() => pg.start('079'), 120000);
  afterAll(() => pg.stop());

  describe('migration 079_committee_roles', () => {
    it('gives an empty database the six usual roles, with their labels and order', async () => {
      const db = await freshDb();
      await db.query(MIGRATION_079);
      const { rows } = await db.query('SELECT key, label, sort_order FROM committee_roles ORDER BY sort_order');
      expect(rows).toEqual([
        { key: 'pastor', label: 'Pastor', sort_order: 1 }, { key: 'conducator', label: 'Conducător', sort_order: 2 },
        { key: 'secretar', label: 'Secretar', sort_order: 3 }, { key: 'casier', label: 'Casier', sort_order: 4 },
        { key: 'cenzor', label: 'Cenzor', sort_order: 5 }, { key: 'membru', label: 'Membru', sort_order: 6 },
      ]);
    });

    it('keeps every committee member and role of an existing install', async () => {
      const db = await freshDb();
      const committee = await addCommittee(db);
      const keys = ['pastor', 'conducator', 'secretar', 'casier', 'cenzor', 'membru'];
      for (const key of keys) await addToCommittee(db, committee, await addMember(db), key);
      const before = await rolesOf(db);
      await db.query(MIGRATION_079);
      expect(await rolesOf(db)).toEqual(before);
      expect(before).toHaveLength(6);
    });

    it('does not fail on a role it does not expect: it becomes a role of its own', async () => {
      const db = await freshDb();
      const committee = await addCommittee(db);
      // The old CHECK allowed only six values; a database edited by hand may hold others
      await db.query('ALTER TABLE committee_members DROP CONSTRAINT committee_members_role_check');
      const odd = ['Trezorier', 'Secretar', "O'Brien \"x\"", 'x'.repeat(50)];
      for (const role of odd) await addToCommittee(db, committee, await addMember(db), role);
      await expect(db.query(MIGRATION_079)).resolves.toBeDefined();
      expect((await rolesOf(db)).map(r => r[1])).toEqual(odd);
      const { rows } = await db.query('SELECT key, label FROM committee_roles WHERE sort_order > 6 ORDER BY sort_order');
      expect(rows.map(r => r.key).sort()).toEqual([...odd].sort());
      // «Secretar» clashes in label with the usual one, so it stays distinct instead of failing
      expect(rows.find(r => r.key === 'Secretar')!.label).not.toBe('Secretar');
    });

    it('refuses an unknown role, a duplicate label and deleting a role in use, in the database', async () => {
      const db = await freshDb();
      const committee = await addCommittee(db);
      await addToCommittee(db, committee, await addMember(db), 'casier');
      await db.query(MIGRATION_079);
      await expect(addToCommittee(db, committee, await addMember(db), 'necunoscut')).rejects.toThrow(/foreign key/);
      await expect(db.query(`DELETE FROM committee_roles WHERE key = 'casier'`)).rejects.toThrow(/foreign key/);
      await expect(db.query(`UPDATE committee_roles SET key = 'altceva' WHERE key = 'casier'`)).rejects.toThrow(/foreign key/);
      await expect(db.query(`INSERT INTO committee_roles (key, label) VALUES ('x', 'CASIER')`)).rejects.toThrow(/duplicate key/);
    });

    it('keeps a trace of every change to a role in the audit log, and none for the ones it created', async () => {
      const db = await freshDb();
      await db.query(MIGRATION_079);
      await db.query(`INSERT INTO users (id, email, password) VALUES (1, 'admin@example.test', 'x')`);
      const count = async () => (await db.query(`SELECT COUNT(*)::int AS n FROM audit_log WHERE entity_type = 'committee_role'`)).rows[0].n;
      expect(await count()).toBe(0);
      const service = new CommitteeRoleService();
      const created = await service.create({ label: 'Trezorier' }, 1);
      await service.update(created.key, { label: 'Contabil' }, 1);
      await service.delete(created.key, 1);
      const { rows } = await db.query(`SELECT action, changes FROM audit_log WHERE entity_type = 'committee_role' ORDER BY id`);
      expect(rows.map(r => r.action)).toEqual(['created', 'updated', 'deleted']);
      expect(rows[1].changes.label).toEqual({ from: 'Trezorier', to: 'Contabil' });
    });
  });

  describe('after the migration', () => {
    async function install() {
      const db = await freshDb();
      await db.query(MIGRATION_079);
      await db.query(`INSERT INTO users (id, email, password) VALUES (1, 'admin@example.test', 'x')`);
      const committee = await addCommittee(db);
      return { db, committee, committees: new CommitteeService(), roles: new CommitteeRoleService() };
    }

    it('accepts a custom role when adding a member', async () => {
      const { db, committee, committees, roles } = await install();
      const created = await roles.create({ label: 'Trezorier' }, 1);
      const member = await addMember(db);
      await committees.addMember(committee, member, created.key, 1);
      expect(await rolesOf(db)).toEqual([[member, 'trezorier']]);
      const history = await db.query(`SELECT description FROM committee_history WHERE action_type = 'member_added'`);
      expect(history.rows[0].description).toContain('"Trezorier"');
    });

    it('rejects an unknown role', async () => {
      const { db, committee, committees } = await install();
      const member = await addMember(db);
      await expect(committees.addMember(committee, member, 'necunoscut', 1)).rejects.toThrow('Rolul nu există');
      await addToCommittee(db, committee, member, 'membru');
      await expect(committees.updateMemberRole(committee, member, 'necunoscut', 1)).rejects.toThrow('Rolul nu există');
      expect(await rolesOf(db)).toEqual([[member, 'membru']]);
    });

    it('renaming a role keeps its key and members', async () => {
      const { db, committee, roles } = await install();
      const member = await addMember(db);
      await addToCommittee(db, committee, member, 'casier');
      const renamed = await roles.update('casier', { label: 'Trezorier' }, 1);
      expect(renamed).toMatchObject({ key: 'casier', label: 'Trezorier', memberCount: 1 });
      expect(await rolesOf(db)).toEqual([[member, 'casier']]);
      const loaded = await new CommitteeRepository().findByIdWithMembers(committee);
      expect(loaded!.members.map(m => [m.role, m.role_label])).toEqual([['casier', 'Trezorier']]);
    });

    it('refuses deleting a role in use, and deletes one that nobody holds', async () => {
      const { db, committee, roles } = await install();
      await addToCommittee(db, committee, await addMember(db), 'cenzor');
      await expect(roles.delete('cenzor', 1)).rejects.toThrow('este folosit de 1 membru');
      await expect(roles.delete('nu-exista', 1)).rejects.toThrow('nu a fost găsit');
      await roles.delete('casier', 1);
      expect((await new CommitteeRoleRepository().list()).map(r => r.key)).not.toContain('casier');
      expect((await db.query(`SELECT 1 FROM committee_members WHERE role = 'cenzor'`)).rowCount).toBe(1);
    });

    it('orders members by the role order, then by name', async () => {
      const { db, committee, roles } = await install();
      const secretary = await addMember(db, 'Zed');
      const second = await addMember(db, 'Amy');
      const chair = await addMember(db, 'Mid');
      const custom = await roles.create({ label: 'Președinte' }, 1);
      await addToCommittee(db, committee, secretary, 'secretar');
      await addToCommittee(db, committee, second, 'secretar');
      await addToCommittee(db, committee, chair, custom.key);
      const repo = new CommitteeRepository();
      expect((await repo.findByIdWithMembers(committee))!.members.map(m => m.member_id)).toEqual([second, secretary, chair]);
      // Moving the custom role to the front moves its members with it
      await roles.update(custom.key, { label: 'Președinte', sortOrder: 0 }, 1);
      expect((await repo.findByIdWithMembers(committee))!.members.map(m => m.member_id)).toEqual([chair, second, secretary]);
    });

    it('refuses a blank or duplicate name, whatever the letter case, and appends to the end', async () => {
      const { roles } = await install();
      await expect(roles.create({ label: '   ' }, 1)).rejects.toThrow('obligatoriu');
      await expect(roles.create({ label: 'casier' }, 1)).rejects.toThrow('Există deja');
      await expect(roles.create({ label: 'x'.repeat(256) }, 1)).rejects.toThrow('cel mult');
      const a = await roles.create({ label: ' Trezorier ' }, 1);
      expect(a).toMatchObject({ key: 'trezorier', label: 'Trezorier', sortOrder: 7 });
      await expect(roles.update('casier', { label: 'TREZORIER' }, 1)).rejects.toThrow('Există deja');
      // Saving a role under its own name is not a duplicate
      await expect(roles.update('casier', { label: 'Casier' }, 1)).resolves.toMatchObject({ key: 'casier' });
    });

    it('builds a stable key from the label and keeps keys apart', async () => {
      const { roles } = await install();
      const taken = (key: string) => new CommitteeRoleRepository().keyExists(key);
      expect(await keyFromLabel('Președinte Adjunct', taken)).toBe('presedinte-adjunct');
      expect(await keyFromLabel('!!!', taken)).toBe('rol');
      expect(await keyFromLabel('Pastor', taken)).toBe('pastor-2');
      // Two labels with the same key: the second gets a number, and renaming never changes either
      const a = await roles.create({ label: 'Ajutor!' }, 1);
      const b = await roles.create({ label: 'Ajutor?' }, 1);
      expect([a.key, b.key]).toEqual(['ajutor', 'ajutor-2']);
      await roles.update('ajutor', { label: 'Altceva' }, 1);
      expect((await roles.list()).map(r => r.key)).toContain('ajutor');
      expect((await keyFromLabel('x'.repeat(200), taken)).length).toBeLessThanOrEqual(50);
    });
  });
});

if (!binDir && mustRun) {
  describe('committee roles', () => {
    it('needs PostgreSQL binaries (initdb, pg_ctl) because CI or REQUIRE_PG is set', () => {
      throw new Error('PostgreSQL binaries not found: install PostgreSQL or unset CI/REQUIRE_PG');
    });
  });
}
