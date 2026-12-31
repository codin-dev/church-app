import { randomBytes } from 'crypto';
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

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { assignClaimRoles } from '../autoRoles';
import { AccessUserService } from '../../services/AccessUserService';
import { AuthService } from '../../services/AuthService';
import { DocumentSignatoriesService } from '../../services/DocumentSignatoriesService';
import { syncSeniorPastorRole } from '../seniorPastorRole';

const pg = new ThrowawayPostgres();
let db: Client;

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  await db.query(`INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male) VALUES ('Pastor', 1, true, true, true)`);
  const member = (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, church_position)
     VALUES ('Ion', 'Popescu', 'Popescu Ion', '1980-01-01', 'M', true, 'Pastor') RETURNING id`)).rows[0].id;
  await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('senior_pastor_member_id', $1)`, [String(member)]);
  const admin = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('a@example.test', $1, true) RETURNING id`, [await bcrypt.hash('x', 4)])).rows[0].id;
  await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'admin'`, [admin]);
  const other = (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member)
     VALUES ('Alt', 'Membru', 'Membru Alt', '1990-01-01', 'M', true) RETURNING id`)).rows[0].id;
  const clerk = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('s@example.test', 'x', true) RETURNING id`)).rows[0].id;
  await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'secretary'`, [clerk]);
  return { member, admin, other, clerk };
}
const SECRETARY = (id: number) => ({ id, roles: ['secretary'], isAdmin: false });
/** A self-claimed account of the picked member: Member only, no Pastor */
async function claimedPick(member: number) {
  const user = (await db.query(`INSERT INTO users (email, password, member_id, is_active) VALUES ('c@example.test', 'x', $1, true) RETURNING id`, [member])).rows[0].id;
  await assignClaimRoles(holder.pool!, user, 'Pastor');
  return user;
}
const roleNames = async (userId: number) => (await db.query(
  `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 ORDER BY r.name`, [userId])).rows.map(r => r.name);

describe.skipIf(!binDir)('leader roles and account creation', () => {
  beforeAll(() => {
    vi.stubEnv('EMAIL_SETTINGS_ENCRYPTION_KEY', randomBytes(32).toString('hex'));
    return pg.start('999');
  }, 120000);
  afterAll(() => vi.unstubAllEnvs());
  afterAll(() => pg.stop());

  it('a self-claim of the leader\'s file gets Member only, and an admin then grants Pastor and the senior pastor role follows', async () => {
    const { member, admin } = await fixture();
    const user = (await db.query(`INSERT INTO users (email, password, member_id, is_active) VALUES ('p@example.test', 'x', $1, true) RETURNING id`, [member])).rows[0].id;
    await assignClaimRoles(holder.pool!, user, 'Pastor');
    expect(await roleNames(user)).toEqual(['member']);
    expect((await db.query(`SELECT details FROM access_audit_log WHERE action = 'account_created' AND target_user_id = $1`, [user])).rows[0].details)
      .toMatchObject({ automatic: true, reason: 'self_claim', leaderRoleWithheld: true });

    const pastor = (await db.query(`SELECT id FROM roles WHERE name = 'pastor'`)).rows[0].id;
    await new AccessUserService().assignRole(admin, user, pastor);
    expect(await roleNames(user)).toEqual(['member', 'pastor', 'senior_pastor']);
  });

  it('an account made from the member page brings Pastor and the senior pastor role once its password is changed', async () => {
    const { member, admin } = await fixture();
    const created = await new AuthService().createAccountForMember(member, 'p2@example.test', { id: admin, roles: ['admin'], isAdmin: true });
    expect(created.email).toBe('p2@example.test');
    const user = (await db.query(`SELECT id FROM users WHERE member_id = $1`, [member])).rows[0].id;
    expect(await roleNames(user)).toEqual([]);
    await new AuthService().changePassword(user, created.temporaryPassword, 'Parola2noua');
    expect(await roleNames(user)).toEqual(['pastor', 'senior_pastor']);
  });

  describe('a claimed account without Pastor never gets the Senior pastor role from a later sync', () => {
    it('A: Pastor granted to a different user', async () => {
      const { member, admin } = await fixture();
      const claimed = await claimedPick(member);
      const x = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('x@example.test', 'x', true) RETURNING id`)).rows[0].id;
      const pastor = (await db.query(`SELECT id FROM roles WHERE name = 'pastor'`)).rows[0].id;
      await new AccessUserService().assignRole(admin, x, pastor);
      expect(await roleNames(claimed)).toEqual(['member']);
    });

    it('B: saving the signatories with the senior pastor unchanged', async () => {
      const { member, other, clerk } = await fixture();
      const claimed = await claimedPick(member);
      await new DocumentSignatoriesService().updateSignatories(member, other, SECRETARY(clerk));
      expect(await roleNames(claimed)).toEqual(['member']);
    });

    it('C: an account made for an unrelated member', async () => {
      const { member, other, clerk } = await fixture();
      const claimed = await claimedPick(member);
      await new AuthService().createAccountForMember(other, 'o@example.test', SECRETARY(clerk));
      expect(await roleNames(claimed)).toEqual(['member']);
    });

    it('D: a non-admin creating the account of the picked member does not give it Senior pastor', async () => {
      const { member, clerk } = await fixture();
      await new AuthService().createAccountForMember(member, 'p3@example.test', SECRETARY(clerk));
      const user = (await db.query(`SELECT id FROM users WHERE member_id = $1`, [member])).rows[0].id;
      expect(await roleNames(user)).toEqual([]);
    });

    it('a holder of Senior pastor without Pastor loses it on the next sync; revoking Pastor takes it too', async () => {
      const { member, admin } = await fixture();
      const user = await claimedPick(member);
      await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'senior_pastor'`, [user]);
      await syncSeniorPastorRole(holder.pool!, null);
      expect(await roleNames(user)).toEqual(['member']);
      const pastor = (await db.query(`SELECT id FROM roles WHERE name = 'pastor'`)).rows[0].id;
      const service = new AccessUserService();
      await service.assignRole(admin, user, pastor);
      expect(await roleNames(user)).toEqual(['member', 'pastor', 'senior_pastor']);
      await service.revokeRole(admin, user, pastor);
      expect(await roleNames(user)).toEqual(['member']);
    });
  });

  it('an admin linking an account to the leader\'s file gives Pastor and then Senior pastor', async () => {
    const { member, admin } = await fixture();
    const user = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('l@example.test', 'x', true) RETURNING id`)).rows[0].id;
    await new AccessUserService().linkMember({ id: admin, roles: ['admin'], isAdmin: true }, user, member);
    expect(await roleNames(user)).toEqual(['pastor', 'senior_pastor']);
  });
});
