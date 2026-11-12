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
import { MemberService } from '../MemberService';
import { AccessUserService } from '../AccessUserService';
import { DiagnosticsService } from '../DiagnosticsService';

const pg = new ThrowawayPostgres();
let db: Client;

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  await db.query(`INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male) VALUES ('Pastor', 1, true, true, true)`);
  const member = async (first: string, last = 'Test', birth = '1980-01-01', position: string | null = null) => (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, church_position)
     VALUES ($1::text, $2::text, $1::text || ' ' || $2::text, $3, 'M', true, $4) RETURNING id`, [first, last, birth, position])).rows[0].id as number;
  const account = async (email: string, memberId: number | null, role: string | null) => {
    const id = (await db.query(
      `INSERT INTO users (email, password, is_active, member_id) VALUES ($1, 'x', true, $2) RETURNING id`, [email, memberId])).rows[0].id as number;
    if (role) await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`, [id, role]);
    return id;
  };
  const adminMember = await member('Ana');
  const otherAdminMember = await member('Bogdan');
  const clerkMember = await member('Corina');
  const pastorMember = await member('Dan');
  const plainMember = await member('Elena');
  return {
    member, account,
    adminMember, otherAdminMember, pastorMember, plainMember,
    admin: await account('admin@example.test', adminMember, 'admin'),
    otherAdmin: await account('admin2@example.test', otherAdminMember, 'admin'),
    clerk: await account('clerk@example.test', clerkMember, 'secretary'),
    pastor: await account('pastor@example.test', pastorMember, 'pastor'),
    plain: await account('plain@example.test', plainMember, null),
  };
}

const isActive = async (userId: number) =>
  (await db.query('SELECT is_active FROM users WHERE id = $1', [userId])).rows[0].is_active as boolean;
const statusOf = async (memberId: number) =>
  (await db.query('SELECT member_status FROM members WHERE id = $1', [memberId])).rows[0].member_status as string;
const isDeleted = async (memberId: number) =>
  (await db.query('SELECT deleted FROM members WHERE id = $1', [memberId])).rows[0].deleted as boolean;
const accountMember = async (userId: number) =>
  (await db.query('SELECT member_id FROM users WHERE id = $1', [userId])).rows[0].member_id as number;
const setStatus = (memberId: number, status: string, actorId: number) =>
  new MemberService().updateMemberStatus(memberId, status, 'Motiv', undefined, undefined, actorId);

describe.skipIf(!binDir)('member guards', () => {
beforeAll(async () => { await pg.start('999'); }, 180000);
afterAll(async () => { await pg.stop(); });

describe('member status change and the linked account', () => {
  it('a non-admin changing an administrator\'s member status leaves the account active', async () => {
    const f = await fixture();
    await setStatus(f.adminMember, 'excluded', f.clerk);
    expect(await statusOf(f.adminMember)).toBe('excluded');
    expect(await isActive(f.admin)).toBe(true);
  });

  it('a non-admin changing a pastor\'s member status leaves the account active', async () => {
    const f = await fixture();
    await setStatus(f.pastorMember, 'transfer', f.clerk);
    expect(await isActive(f.pastor)).toBe(true);
  });

  it('still blocks and restores an ordinary account', async () => {
    const f = await fixture();
    await setStatus(f.plainMember, 'excluded', f.clerk);
    expect(await isActive(f.plain)).toBe(false);
    await setStatus(f.plainMember, 'active', f.clerk);
    expect(await isActive(f.plain)).toBe(true);
  });

  it('does not reactivate an account an administrator deactivated', async () => {
    const f = await fixture();
    await new AccessUserService().deactivate(f.admin, f.plain);
    await setStatus(f.plainMember, 'excluded', f.clerk);
    await setStatus(f.plainMember, 'active', f.clerk);
    expect(await isActive(f.plain)).toBe(false);
  });

  it('does not reactivate an account deactivated by an administrator after the status change', async () => {
    const f = await fixture();
    await setStatus(f.plainMember, 'excluded', f.clerk);
    await new AccessUserService().reactivate(f.admin, f.plain);
    await new AccessUserService().deactivate(f.admin, f.plain);
    await setStatus(f.plainMember, 'active', f.clerk);
    expect(await isActive(f.plain)).toBe(false);
  });

  it('an administrator may block another administrator, never their own account', async () => {
    const f = await fixture();
    await setStatus(f.otherAdminMember, 'excluded', f.admin);
    expect(await isActive(f.otherAdmin)).toBe(false);
    await setStatus(f.adminMember, 'excluded', f.admin);
    expect(await isActive(f.admin)).toBe(true);
  });
});

// The route lets only an administrator merge (diagnostics.routes.test.ts); these are the checks on the pair
describe('member merge', () => {
  const merge = (keep: number, remove: number, actorId: number) => new DiagnosticsService().mergeMembers(keep, remove, actorId);

  it('refuses two members that are not duplicates', async () => {
    const f = await fixture();
    await expect(merge(f.plainMember, f.pastorMember, f.admin)).rejects.toThrow(/dubluri/);
    expect(await isDeleted(f.pastorMember)).toBe(false);
  });

  it('merges a real duplicate (same name and birth date, any letter case) and moves its account', async () => {
    const f = await fixture();
    const keep = await f.member('elena');
    await merge(keep, f.plainMember, f.admin);
    expect(await isDeleted(f.plainMember)).toBe(true);
    expect(await accountMember(f.plain)).toBe(keep);
  });

  it('refuses to remove the record of the church leader', async () => {
    const f = await fixture();
    const leader = await f.member('Florin', 'Test', '1970-05-05', 'Pastor');
    const copy = await f.member('Florin', 'Test', '1970-05-05');
    await expect(merge(copy, leader, f.admin)).rejects.toThrow(/conduce biserica/);
    expect(await isDeleted(leader)).toBe(false);
  });
});
});
