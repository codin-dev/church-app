import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The repositories and services under test talk to the throwaway database through this pool
const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ConfidentialLogRepository } from '../../repositories/ConfidentialLogRepository';
import { MemberImportService } from '../../services/MemberImportService';
import { SettingsService } from '../../services/SettingsService';
import { MemberService } from '../../services/MemberService';
import { ServantPositionService } from '../../services/ServantPositionService';
import { ServantTypeService } from '../../services/ServantTypeService';
import { MIGRATIONS, ThrowawayPostgres, binDir, mustRun } from '../../test/throwawayPostgres';
import { ROLE_MISMATCHES, addAccount, addMember } from './servantFixtures';

const MIGRATION_078 = readFileSync(join(MIGRATIONS, '078_servant_types.sql'), 'utf8');
const pg = new ThrowawayPostgres();
const importDir = mkdtempSync(join(tmpdir(), 'servant-import-'));
let importCounter = 0;

/** A copy of the database with every migration before 078; the code under test uses it too */
async function freshDb(): Promise<Client> {
  const { db, pool } = await pg.freshDb();
  holder.pool = pool;
  // The position service reads the users flag added by 083, which does not depend on 078
  await db.query(readFileSync(join(MIGRATIONS, '083_temporary_password.sql'), 'utf8'));
  return db;
}

describe.skipIf(!binDir)('migration 078_servant_types: position and Pastor role', () => {
  beforeAll(() => pg.start('078'), 120000);
  afterAll(async () => {
    await pg.stop();
    rmSync(importDir, { recursive: true, force: true });
  });

    const roleOf = async (db: Client, userId: number) =>
      (await db.query(`SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 AND r.name = 'pastor'`, [userId])).rowCount === 1;

    async function install() {
      const db = await freshDb();
      const actorMember = await addMember(db, 'Pastor');
      const actorUser = await addAccount(db, actorMember, ['pastor', 'member']);
      const target = await addMember(db, null);
      const targetUser = await addAccount(db, target, ['member']);
      await db.query(MIGRATION_078);
      const clerk = await addAccount(db, await addMember(db, null), ['member']);
      return { db, actor: { id: actorUser, roles: ['pastor', 'member'], isAdmin: false }, target, targetUser, secretary: { id: clerk, roles: ['secretary'], isAdmin: false } };
    }

    it('grants the role with a leading position and takes it back, writing both to the access history', async () => {
      const { db, actor, target, targetUser } = await install();
      const service = new ServantPositionService();
      await service.setPosition(actor, target, 'Pastor');
      expect(await roleOf(db, targetUser)).toBe(true);
      await service.setPosition(actor, target, 'Diacon');
      expect(await roleOf(db, targetUser)).toBe(false);
      const { rows } = await db.query(
        `SELECT action, actor_user_id, target_user_id FROM access_audit_log WHERE target_user_id = $1 ORDER BY id`, [targetUser]);
      expect(rows).toEqual([
        { action: 'role_assigned', actor_user_id: actor.id, target_user_id: targetUser },
        { action: 'role_revoked', actor_user_id: actor.id, target_user_id: targetUser },
      ]);
    });

    it('rolls the position back when the role change fails', async () => {
      const { db, actor, target, targetUser } = await install();
      await db.query('ALTER TABLE access_audit_log RENAME TO access_audit_log_gone');
      await expect(new ServantPositionService().setPosition(actor, target, 'Pastor')).rejects.toThrow();
      expect((await db.query('SELECT church_position FROM members WHERE id = $1', [target])).rows[0].church_position).toBeNull();
      expect(await roleOf(db, targetUser)).toBe(false);
    });

    it('refuses a secretary and a self-grant against the real data', async () => {
      const { db, actor, target } = await install();
      const secretary = { id: actor.id + 100, roles: ['secretary'], isAdmin: false };
      await expect(new ServantPositionService().setPosition(secretary, target, 'Pastor')).rejects.toThrow('Doar un utilizator cu rolul Pastor');
      const { rows } = await db.query(`SELECT member_id FROM users WHERE id = $1`, [actor.id]);
      const own = rows[0].member_id;
      await db.query('UPDATE members SET church_position = $2 WHERE id = $1', [own, 'Diacon']);
      await expect(new ServantPositionService().setPosition(actor, own, 'Pastor')).rejects.toThrow('Nu vă puteți da singur');
    });


    it('keeps a leader on the list: unregistering or deleting the member is refused until the position is removed', async () => {
      const { db, actor, target, targetUser } = await install();
      const service = new ServantPositionService();
      const members = new MemberService();
      await service.setPosition(actor, target, 'Pastor');

      await expect(members.updateMember(target, { is_registered_member: false }, actor.id, actor)).rejects.toThrow('Scoateți-l întâi din lista de slujitori');
      await expect(members.deleteMember(target, actor.id)).rejects.toThrow('Scoateți-l întâi din lista de slujitori');
      expect((await db.query('SELECT deleted, is_registered_member FROM members WHERE id = $1', [target])).rows[0])
        .toEqual({ deleted: false, is_registered_member: true });
      expect(await roleOf(db, targetUser)).toBe(true);

      await service.setPosition(actor, target, null);
      expect(await roleOf(db, targetUser)).toBe(false);
      await members.deleteMember(target, actor.id);
      expect((await db.query('SELECT deleted FROM members WHERE id = $1', [target])).rows[0].deleted).toBe(true);
    });

    it('lets a deleted or unregistered leader be taken off the list, and the role goes with it', async () => {
      const { db, actor, target, targetUser } = await install();
      const service = new ServantPositionService();
      await service.setPosition(actor, target, 'Pastor');
      await db.query('UPDATE members SET deleted = true, is_registered_member = false WHERE id = $1', [target]);
      await service.setPosition(actor, target, null);
      expect((await db.query('SELECT church_position FROM members WHERE id = $1', [target])).rows[0].church_position).toBeNull();
      expect(await roleOf(db, targetUser)).toBe(false);
      // ...but nobody can give a position to a deleted member
      await expect(service.setPosition(actor, target, 'Diacon')).rejects.toThrow();
    });

    it('keeps the senior pastor on the list even without a leading position', async () => {
      const { actor, target } = await install();
      await new SettingsService().writeSettings({ senior_pastor_member_id: String(target) }, actor.id);
      await expect(new MemberService().deleteMember(target, actor.id)).rejects.toThrow('Scoateți-l întâi');
    });

    it('lets only who may give the Pastor role change the contact of a leader who has no account yet', async () => {
      const { db, actor, secretary: SECRETARY } = await install();
      const leader = await addMember(db, 'Pastor');   // a leading position, no account
      const members = new MemberService();
      await expect(members.updateMember(leader, { email: 'new@example.test' }, SECRETARY.id, SECRETARY)).rejects.toThrow('Doar un utilizator cu rolul Pastor poate schimba');
      await expect(members.updateMember(leader, { phone_number: '0712345678' }, SECRETARY.id, SECRETARY)).rejects.toThrow('Doar un utilizator cu rolul Pastor poate schimba');
      await members.updateMember(leader, { phone_number: '0712345678' }, actor.id, actor);
      // Other members, and a leader who already has an account, are not affected
      const plain = await addMember(db, 'Diacon');
      await members.updateMember(plain, { phone_number: '0712345679' }, SECRETARY.id, SECRETARY);
      const withAccount = await addMember(db, 'Pastor');
      await addAccount(db, withAccount, ['member']);
      await members.updateMember(withAccount, { phone_number: '0712345680' }, SECRETARY.id, SECRETARY);
    });

    /** Imports the rows (CSV text) as the actor; each row is `first,last,phone,registered` for a person born 1970-01-01 */
    async function runImport(actor: { id: number; roles: string[]; isAdmin: boolean }, rows: string[][]) {
      const file = join(importDir, `import-${++importCounter}.csv`);
      writeFileSync(file, ['prenume,nume,data_nasterii,gen,telefon,membru_inregistrat',
        ...rows.map(r => `${r[0]},${r[1]},1970-01-01,M,${r[2]},${r[3]}`)].join('\n'));
      return new MemberImportService().executeImport(file, actor.id, undefined, actor);
    }

    it('import: a leader row with "Nu" is refused and reported for its row, the other rows still import', async () => {
      const { db, actor, target, targetUser } = await install();
      await new ServantPositionService().setPosition(actor, target, 'Pastor');
      const { rows: [leader] } = await db.query('SELECT first_name FROM members WHERE id = $1', [target]);
      const plain = await addMember(db, null);
      const { rows: [other] } = await db.query('SELECT first_name FROM members WHERE id = $1', [plain]);

      const result = await runImport(actor, [
        [leader.first_name, 'Test', '', 'Nu'],
        [other.first_name, 'Test', '0711111111', 'Da'],
        ['Nou', 'Venit', '0722222222', 'Da'],
      ]);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatchObject({ row: 2 });
      expect(result.errors[0].message).toContain('Scoateți-l întâi din lista de slujitori');
      expect(result).toMatchObject({ success: true, updated: 1, created: 1, skipped: 1 });
      expect((await db.query('SELECT is_registered_member FROM members WHERE id = $1', [target])).rows[0].is_registered_member).toBe(true);
      expect(await roleOf(db, targetUser)).toBe(true);
      expect((await db.query('SELECT phone_number FROM members WHERE id = $1', [plain])).rows[0].phone_number).toBe('0711111111');
    });

    it('import: a contact change of a leader without an account is refused for a non-manager, allowed for a Pastor', async () => {
      const { db, actor, secretary } = await install();
      const leader = await addMember(db, 'Pastor');   // a leading position, no account
      const { rows: [l] } = await db.query('SELECT first_name FROM members WHERE id = $1', [leader]);
      const extra = [['Ana', 'Nouă', '0733333333', 'Da'], ['Dan', 'Nou', '0744444444', 'Da']];

      const refused = await runImport(secretary, [[l.first_name, 'Test', '0755555555', 'Da'], ...extra]);
      expect(refused.errors).toHaveLength(1);
      expect(refused.errors[0].message).toContain('Doar un utilizator cu rolul Pastor poate schimba');
      expect(refused).toMatchObject({ created: 2, updated: 0 });
      expect((await db.query('SELECT phone_number FROM members WHERE id = $1', [leader])).rows[0].phone_number).toBeNull();

      const allowed = await runImport(actor, [[l.first_name, 'Test', '0755555555', 'Da']]);
      expect(allowed.errors).toEqual([]);
      expect(allowed.updated).toBe(1);
      expect((await db.query('SELECT phone_number FROM members WHERE id = $1', [leader])).rows[0].phone_number).toBe('0755555555');
    });

    it('deleting a leading type revokes the role of the accounts it clears, and needs a Pastor role holder', async () => {
      const { db, actor, secretary: SECRETARY } = await install();
      const service = new ServantTypeService();
      const created = await service.create({ name: 'Episcop', leadsChurch: true, signsDocuments: false, requiresMale: true }, actor);
      const gone = await addMember(db, 'Episcop', { deleted: true });
      const goneUser = await addAccount(db, gone, ['pastor']);
      await expect(service.delete(created.id, SECRETARY)).rejects.toThrow('Doar un utilizator cu rolul Pastor');
      expect(await roleOf(db, goneUser)).toBe(true);
      await service.delete(created.id, actor);
      expect(await roleOf(db, goneUser)).toBe(false);
      const { rows } = await db.query(`SELECT action, actor_user_id FROM access_audit_log WHERE target_user_id = $1`, [goneUser]);
      expect(rows).toEqual([{ action: 'role_revoked', actor_user_id: actor.id }]);
      expect((await service.canManageLeaders(actor))).toBe(true);
      expect((await service.canManageLeaders(SECRETARY))).toBe(false);
    });

    it('tells a role given at claim from one with no author recorded', async () => {
      const { db, targetUser, target } = await install();
      const claimMember = await addMember(db, 'Pastor');
      const claimUser = await addAccount(db, claimMember, []);
      // Installs from before the self-claim ruling hold Pastor roles given automatically on a claim
      await db.query(`INSERT INTO user_roles (user_id, role_id, assigned_by) SELECT $1, id, NULL FROM roles WHERE name = 'pastor'`, [claimUser]);
      await db.query(
        `INSERT INTO access_audit_log (actor_user_id, action, target_user_id, target_role_id, details)
         SELECT NULL, 'role_assigned', $1, id, '{"automatic":true,"reason":"church_position"}'::jsonb FROM roles WHERE name = 'pastor'`, [claimUser]);
      const oldMember = await addMember(db, null);
      const oldUser = await addAccount(db, oldMember, ['pastor']);   // no author, no history
      const rows = await new ConfidentialLogRepository().pastors();
      const byUser = (id: number) => rows.find(r => r.user_id === id)!;
      expect(byUser(claimUser)).toMatchObject({ assigned_by: null, given_on_claim: true });
      expect(byUser(oldUser)).toMatchObject({ assigned_by: null, given_on_claim: false });
      expect(target).toBeDefined(); expect(targetUser).toBeDefined();
    });

    it('lists the accounts whose position and role disagree, and 078 changed none of them', async () => {
      const db = await freshDb();
      const a = await addMember(db, 'Pastor'); const b = await addMember(db, 'Pastor'); const c = await addMember(db, null);
      await addAccount(db, a, ['pastor']);                   // in sync
      const noRole = await addAccount(db, b, ['member']);    // position, no role
      const roleOnly = await addAccount(db, c, ['pastor']);  // role, no position
      const rolesBefore = (await db.query('SELECT user_id, role_id FROM user_roles ORDER BY 1, 2')).rows;
      await db.query(MIGRATION_078);
      expect((await db.query('SELECT user_id, role_id FROM user_roles ORDER BY 1, 2')).rows).toEqual(rolesBefore);
      const { rows } = await db.query(ROLE_MISMATCHES);
      expect(rows.map(r => [r.user_id, r.mismatch])).toEqual([
        [noRole, 'leading position, no Pastor role'], [roleOnly, 'Pastor role, no leading position'],
      ]);
    });
});

if (!binDir && mustRun) {
  describe('migration 078_servant_types: position and Pastor role', () => {
    it('needs PostgreSQL binaries (initdb, pg_ctl) because CI or REQUIRE_PG is set', () => {
      throw new Error('PostgreSQL binaries not found: install PostgreSQL or unset CI/REQUIRE_PG');
    });
  });
}
