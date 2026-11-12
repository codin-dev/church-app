import type { Client } from 'pg';
import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
vi.mock('../EmailService', () => ({
  EmailService: class {
    sendPasswordChangedEmail = async () => undefined;
    sendAccountWelcomeEmail = async () => undefined;
  },
}));

import { readFileSync } from 'fs';
import { join } from 'path';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { AuthService } from '../AuthService';
import { AccessUserService } from '../AccessUserService';
import { ServantTypeService } from '../ServantTypeService';
import { ServantPositionService } from '../ServantPositionService';

const pg = new ThrowawayPostgres();
const pgBefore = new ThrowawayPostgres();
let db: Client;

const ADMIN = (id: number) => ({ id, roles: ['admin'], isAdmin: true });
const SECRETARY = (id: number) => ({ id, roles: ['secretary'], isAdmin: false });
const NEW_PASSWORD = 'Parola2nou';

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  await db.query(`INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male) VALUES ('Pastor', 1, true, true, true), ('Diacon', 2, false, false, true)`);
  const member = async (position: string | null, name: string) => (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, church_position)
     VALUES ($1::text, 'Test', $1::text || ' Test', '1980-01-01', 'M', true, $2) RETURNING id`, [name, position])).rows[0].id as number;
  const user = async (email: string, role: string) => {
    const id = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ($1, 'x', true) RETURNING id`, [email])).rows[0].id as number;
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`, [id, role]);
    return id;
  };
  const leader = await member('Pastor', 'Ion');
  await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('senior_pastor_member_id', $1)`, [String(leader)]);
  return { leader, other: await member(null, 'Alt'), admin: await user('a@example.test', 'admin'), clerk: await user('s@example.test', 'secretary'), member };
}

const accountOf = async (memberId: number) => (await db.query(
  'SELECT id, password, has_temporary_password AS temp, leader_role_pending AS pending FROM users WHERE member_id = $1', [memberId])).rows[0];
const roleNames = async (userId: number) => (await db.query(
  `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 ORDER BY r.name`, [userId])).rows.map(r => r.name);
const change = (memberId: number, oldPassword: string) =>
  accountOf(memberId).then(a => new AuthService().changePassword(a.id, oldPassword, NEW_PASSWORD));

describe.skipIf(!binDir)('temporary password and the Pastor role', () => {
  beforeAll(async () => { await pg.start('999'); await pgBefore.start('083'); }, 180000);
  afterAll(async () => { await pg.stop(); await pgBefore.stop(); });

  it('an account created for a member has a temporary password', async () => {
    const { other, admin } = await fixture();
    await new AuthService().createAccountForMember(other, 'o@example.test', ADMIN(admin));
    expect(await accountOf(other)).toMatchObject({ temp: true, pending: false });
  });

  it('changing or resetting the password clears it', async () => {
    const { other, leader, admin } = await fixture();
    const auth = new AuthService();
    const created = await auth.createAccountForMember(other, 'o@example.test', ADMIN(admin));
    await change(other, created.temporaryPassword);
    expect(await accountOf(other)).toMatchObject({ temp: false, pending: false });

    const second = await auth.createAccountForMember(leader, 'l@example.test', ADMIN(admin));
    expect(second.temporaryPassword).toBeTruthy();
    const account = await accountOf(leader);
    await db.query(`INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, encode(sha256('tok'::bytea), 'hex'), NOW() + INTERVAL '1 hour')`, [account.id]);
    await auth.resetPassword('tok', NEW_PASSWORD);
    const after = await accountOf(leader);
    expect(after).toMatchObject({ temp: false, pending: false });
    expect(await bcrypt.compare(NEW_PASSWORD, after.password)).toBe(true);
  });

  it('a leading position does not grant the Pastor role while the password is temporary, and says why', async () => {
    const { other, admin, member } = await fixture();
    await new AuthService().createAccountForMember(other, 'o@example.test', ADMIN(admin));
    const account = await accountOf(other);
    // The admin of a fresh install may manage leaders; the account is not the admin's own
    const result = await new ServantPositionService().setPosition(ADMIN(admin), other, 'Pastor');
    expect(result.roleWithheldMessage).toMatch(/parola temporară/);
    expect(await accountOf(other)).toMatchObject({ temp: true, pending: true });
    expect(await roleNames(account.id)).toEqual([]);
    expect((await db.query('SELECT church_position FROM members WHERE id = $1', [other])).rows[0].church_position).toBe('Pastor');
    // The same position on an account with a chosen password grants the role
    const settled = await member(null, 'Liber');
    await db.query(`INSERT INTO users (email, password, member_id, is_active) VALUES ('f@example.test', 'x', $1, true)`, [settled]);
    expect((await new ServantPositionService().setPosition(ADMIN(admin), settled, 'Pastor')).roleWithheldMessage).toBeUndefined();
    expect(await roleNames((await accountOf(settled)).id)).toEqual(['pastor']);
  });

  it('a position given during a temporary password brings Pastor and senior pastor at the password change', async () => {
    const { other, admin, clerk } = await fixture();
    const created = await new AuthService().createAccountForMember(other, 'o@example.test', SECRETARY(clerk));
    await db.query(`UPDATE church_settings SET setting_value = $1 WHERE setting_key = 'senior_pastor_member_id'`, [String(other)]);
    expect(await accountOf(other)).toMatchObject({ temp: true, pending: false });
    await new ServantPositionService().setPosition(ADMIN(admin), other, 'Pastor');
    expect(await accountOf(other)).toMatchObject({ temp: true, pending: true });
    expect(await roleNames((await accountOf(other)).id)).toEqual([]);
    await change(other, created.temporaryPassword);
    expect(await roleNames((await accountOf(other)).id)).toEqual(['pastor', 'senior_pastor']);
  });

  it('linking an account with a temporary password to a leader leaves the role pending only for an authorised actor', async () => {
    const { leader, other, admin, clerk } = await fixture();
    const auth = new AuthService();
    await auth.createAccountForMember(other, 'o@example.test', ADMIN(admin));
    const account = await accountOf(other);
    const { grantLeaderRoleOnLink, defaultLeaderRoleOnLinkDeps } = await import('../LeaderRoleOnLink');
    const run = async (actor: ReturnType<typeof ADMIN>) => {
      const client = await holder.pool!.connect();
      try { return await grantLeaderRoleOnLink(client, actor, account.id, leader, defaultLeaderRoleOnLinkDeps()); } finally { client.release(); }
    };
    await run(SECRETARY(clerk));
    expect((await accountOf(other)).pending).toBe(false);
    expect(await run(ADMIN(admin))).toBe(false);
    expect((await accountOf(other)).pending).toBe(true);
  });

  it('tells whoever creates the account what happens with the leader role', async () => {
    const { leader, other, admin, clerk } = await fixture();
    const auth = new AuthService();
    expect((await auth.createAccountForMember(other, 'o@example.test', ADMIN(admin))).roleNote).toBeNull();
    expect((await auth.createAccountForMember(leader, 'l@example.test', ADMIN(admin))).roleNote).toMatch(/prima schimbare a parolei/);
    const second = await db.query(`INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, church_position)
      VALUES ('Alt', 'Lider', 'Lider Alt', '1981-01-01', 'M', true, 'Pastor') RETURNING id`);
    expect((await auth.createAccountForMember(second.rows[0].id, 'l2@example.test', SECRETARY(clerk))).roleNote).toMatch(/cineva care poate gestiona/);
  });

  describe('a pending Pastor role is cancelled by a later decision', () => {
    const pendingLeader = async () => {
      const f = await fixture();
      const created = await new AuthService().createAccountForMember(f.leader, 'l@example.test', ADMIN(f.admin));
      expect(await accountOf(f.leader)).toMatchObject({ pending: true });
      return { ...f, created };
    };

    it('F1: relinking the account to another leader by someone not authorised cancels it', async () => {
      const { leader, clerk, member, created } = await pendingLeader();
      const second = await member('Pastor', 'Alt');
      await new AccessUserService().linkMember(SECRETARY(clerk), (await accountOf(leader)).id, second);
      expect(await accountOf(second)).toMatchObject({ pending: false });
      await new AuthService().changePassword((await accountOf(second)).id, created.temporaryPassword, NEW_PASSWORD);
      expect(await roleNames((await accountOf(second)).id)).toEqual([]);
    });

    it('F2: revoking Pastor from Users cancels it', async () => {
      const { leader, admin, created } = await pendingLeader();
      const pastor = (await db.query(`SELECT id FROM roles WHERE name = 'pastor'`)).rows[0].id;
      await new AccessUserService().revokeRole(admin, (await accountOf(leader)).id, pastor);
      expect(await accountOf(leader)).toMatchObject({ pending: false });
      await change(leader, created.temporaryPassword);
      expect(await roleNames((await accountOf(leader)).id)).toEqual([]);
    });

    it('F3: removing the position, then a type that leads the church, does not bring it back', async () => {
      const { other, admin } = await fixture();
      const created = await new AuthService().createAccountForMember(other, 'o@example.test', ADMIN(admin));
      const positions = new ServantPositionService();
      await positions.setPosition(ADMIN(admin), other, 'Pastor');
      expect(await accountOf(other)).toMatchObject({ pending: true });
      await positions.setPosition(ADMIN(admin), other, null);
      expect(await accountOf(other)).toMatchObject({ pending: false });
      await positions.setPosition(ADMIN(admin), other, 'Diacon');
      await new ServantTypeService().update(
        (await db.query(`SELECT id FROM servant_types WHERE name = 'Diacon'`)).rows[0].id,
        { name: 'Diacon', sortOrder: 2, leadsChurch: true, signsDocuments: false, requiresMale: true }, ADMIN(admin));
      await change(other, created.temporaryPassword);
      expect(await roleNames((await accountOf(other)).id)).toEqual([]);
    });
  });

  it('the flag does not affect existing accounts', async () => {
    const fresh = await pgBefore.freshDb();
    await fresh.db.query(`INSERT INTO users (email, password, is_active) VALUES ('old@example.test', 'x', true)`);
    await fresh.db.query(readFileSync(join(MIGRATIONS, '083_temporary_password.sql'), 'utf8'));
    expect((await fresh.db.query('SELECT has_temporary_password AS t, leader_role_pending AS p FROM users')).rows)
      .toEqual([{ t: false, p: false }]);
  });

  describe('the Pastor role of a leading member at the first password change', () => {
    it('is not given when a non-admin created the account', async () => {
      const { leader, clerk } = await fixture();
      const created = await new AuthService().createAccountForMember(leader, 'l@example.test', SECRETARY(clerk));
      expect(await accountOf(leader)).toMatchObject({ temp: true, pending: false });
      await change(leader, created.temporaryPassword);
      expect(await roleNames((await accountOf(leader)).id)).toEqual([]);
    });

    it('is given, with the senior pastor role and the access history, when an administrator created it', async () => {
      const { leader, admin } = await fixture();
      const created = await new AuthService().createAccountForMember(leader, 'l@example.test', ADMIN(admin));
      const account = await accountOf(leader);
      expect(account).toMatchObject({ temp: true, pending: true });
      expect(await roleNames(account.id)).toEqual([]);
      await change(leader, created.temporaryPassword);
      expect(await accountOf(leader)).toMatchObject({ temp: false, pending: false });
      expect(await roleNames(account.id)).toEqual(['pastor', 'senior_pastor']);
      const { rows } = await db.query(
        `SELECT action, details FROM access_audit_log WHERE target_user_id = $1 AND action = 'role_assigned' ORDER BY id`, [account.id]);
      expect(rows).toHaveLength(2);
      expect(rows[0].details).toMatchObject({ reason: 'church_position', afterPasswordChange: true });
      expect(rows[1].details).toMatchObject({ reason: 'senior_pastor', automatic: true });
    });

    it('is given by a password reset too, and only once', async () => {
      const { leader, admin } = await fixture();
      await new AuthService().createAccountForMember(leader, 'l@example.test', ADMIN(admin));
      const account = await accountOf(leader);
      await db.query(`INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, encode(sha256('tok'::bytea), 'hex'), NOW() + INTERVAL '1 hour')`, [account.id]);
      await new AuthService().resetPassword('tok', NEW_PASSWORD);
      expect(await roleNames(account.id)).toEqual(['pastor', 'senior_pastor']);
      // An administrator takes the role away; a later change does not give it back
      await db.query(`DELETE FROM user_roles WHERE user_id = $1`, [account.id]);
      await new AuthService().changePassword(account.id, NEW_PASSWORD, 'Alta3parola');
      expect(await roleNames(account.id)).toEqual([]);
    });

    it('is not given when the position was removed before the change', async () => {
      const { leader, admin } = await fixture();
      const created = await new AuthService().createAccountForMember(leader, 'l@example.test', ADMIN(admin));
      await db.query(`UPDATE members SET church_position = NULL WHERE id = $1`, [leader]);
      await change(leader, created.temporaryPassword);
      expect(await roleNames((await accountOf(leader)).id)).toEqual([]);
    });
  });
});
