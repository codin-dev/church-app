import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { MemberRepository } from '../MemberRepository';
import { LEADER_ROLE } from '../../services/ServantLeadership';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('MemberRepository.findAllServants', () => {
  beforeAll(async () => {
    await pg.start('999');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    await db.query(`INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male) VALUES ('Lider', 1, true, true, true)`);
    const member = async (name: string) => (await db.query(
      `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, church_position)
       VALUES ($1::text, 'Test', $1::text || ' Test', '1980-01-01', 'M', true, 'Lider') RETURNING id`, [name])).rows[0].id as number;
    const account = async (memberId: number, email: string, pending = false) => (await db.query(
      `INSERT INTO users (email, password, member_id, is_active, leader_role_pending) VALUES ($1, 'x', $2, true, $3) RETURNING id`,
      [email, memberId, pending])).rows[0].id as number;
    const withRole = await account(await member('A'), 'a@example.test');
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`, [withRole, LEADER_ROLE]);
    await account(await member('B'), 'b@example.test', true);
    await member('C');
  }, 120000);
  afterAll(() => pg.stop());

  it('reports the account and whether it holds the leader role, for a leader with the role, without it and with no account', async () => {
    const rows = await new MemberRepository().findAllServants(LEADER_ROLE);
    const by = (first: string) => rows.find(r => r.first_name === first)!;
    expect(rows).toHaveLength(3);
    expect(by('A')).toMatchObject({ has_leader_role: true, leader_role_pending: false });
    expect(by('A').account_user_id).toEqual(expect.any(Number));
    expect(by('B')).toMatchObject({ has_leader_role: false, leader_role_pending: true });
    expect(by('B').account_user_id).toEqual(expect.any(Number));
    expect(by('C')).toMatchObject({ account_user_id: null, has_leader_role: false });
  });
});
