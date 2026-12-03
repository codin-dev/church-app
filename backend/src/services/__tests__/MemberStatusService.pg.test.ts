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
import { MemberStatusService } from '../MemberStatusService';

const pg = new ThrowawayPostgres();
let db: Client;

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  const member = async (first: string, registered = true) => (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member)
     VALUES ($1::text, 'Pop', $1::text || ' Pop', '1980-01-01', 'M', $2) RETURNING id`, [first, registered])).rows[0].id as number;
  const clerk = (await db.query(
    `INSERT INTO users (email, password, is_active, member_id) VALUES ('clerk@example.test', 'x', true, $1) RETURNING id`,
    [await member('Clerk')])).rows[0].id as number;
  await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'secretary'`, [clerk]);

  const head = await member('Ion');
  const spouse = await member('Maria');
  const child = await member('Andrei', false);
  const stranger = await member('Vlad');
  const family = (await db.query(
    `INSERT INTO families (family_name, head_of_household_id) VALUES ('Familia Pop', $1) RETURNING id`, [head])).rows[0].id;
  await db.query(
    `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id)
     VALUES ($1, $2, 'spouse', $3), ($1, $4, 'child', $3)`, [family, spouse, head, child]);
  const headAccount = (await db.query(
    `INSERT INTO users (email, password, is_active, member_id) VALUES ('ion@example.test', 'x', true, $1) RETURNING id`,
    [head])).rows[0].id as number;
  return { clerk, head, spouse, child, stranger, headAccount };
}

const row = async (id: number) => (await db.query(
  `SELECT member_status, to_char(left_date, 'YYYY-MM-DD') AS left_date, reason_for_leaving FROM members WHERE id = $1`, [id])).rows[0];
const service = () => new MemberStatusService();

describe.skipIf(!binDir)('member status changes', () => {
  beforeAll(async () => { await pg.start('999'); }, 180000);
  afterAll(async () => { await pg.stop(); });

  it('keeps the date the person chose and writes a history entry', async () => {
    const f = await fixture();
    await service().updateMemberStatus(f.head, { status: 'deceased', effectiveDate: '2025-12-28' }, f.clerk);
    expect(await row(f.head)).toMatchObject({ member_status: 'deceased', left_date: '2025-12-28', reason_for_leaving: null });
    const history = await service().getHistory(f.head);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ status: 'deceased', effective_date: '2025-12-28' });
  });

  it('refuses a date in the future and an inactive status without a reason', async () => {
    const f = await fixture();
    await expect(service().updateMemberStatus(f.head, { status: 'deceased', effectiveDate: '2999-01-01' }, f.clerk))
      .rejects.toThrow('Data nu poate fi în viitor');
    await expect(service().updateMemberStatus(f.head, { status: 'manual' }, f.clerk)).rejects.toThrow('Motivul este obligatoriu');
    expect((await row(f.head)).member_status).toBe('active');
  });

  it('moves exactly the family members chosen on a transfer', async () => {
    const f = await fixture();
    await service().updateMemberStatus(f.head, {
      status: 'transfer', transferToChurch: 'Biserica Speranța', familyMemberIds: [f.spouse],
    }, f.clerk);
    expect((await row(f.spouse)).member_status).toBe('transfer');
    expect((await row(f.child)).member_status).toBe('active');
  });

  it('refuses someone outside the family and changes nothing', async () => {
    const f = await fixture();
    await expect(service().updateMemberStatus(f.head, {
      status: 'transfer', transferToChurch: 'Biserica Speranța', familyMemberIds: [f.stranger],
    }, f.clerk)).rejects.toThrow('nu este un membru activ al familiei');
    expect((await row(f.head)).member_status).toBe('active');
    expect((await row(f.stranger)).member_status).toBe('active');
  });

  it('shows the account to block and suggests the child only once no registered adult stays', async () => {
    const f = await fixture();
    let impact = await service().getImpact(f.head, 'transfer', f.clerk);
    expect(impact.accounts).toEqual([{ email: 'ion@example.test', effect: 'blocked' }]);
    expect(impact.family.map(m => [m.relationship_type, m.suggested])).toEqual([['spouse', false], ['child', false]]);

    await service().updateMemberStatus(f.spouse, { status: 'manual', reason: 'Nu mai participă' }, f.clerk);
    impact = await service().getImpact(f.head, 'transfer', f.clerk);
    expect(impact.family).toEqual([expect.objectContaining({ id: f.child, suggested: true })]);
  });

  it('without a choice keeps the old rule: the dependent follows the last registered adult', async () => {
    const f = await fixture();
    await service().updateMemberStatus(f.spouse, { status: 'manual', reason: 'Nu mai participă' }, f.clerk);
    await service().updateMemberStatus(f.head, { status: 'transfer', transferToChurch: 'Biserica Speranța' }, f.clerk);
    expect((await row(f.child)).member_status).toBe('transfer');
  });

  it('correcting the details of a member who left does not block again an account kept active', async () => {
    const f = await fixture();
    await service().updateMemberStatus(f.head, { status: 'transfer', transferToChurch: 'Biserica Speranța' }, f.clerk);
    await db.query('UPDATE users SET is_active = true WHERE id = $1', [f.headAccount]);
    await service().updateMemberStatus(f.head, { status: 'transfer', transferToChurch: 'Biserica Harul' }, f.clerk);
    const active = (await db.query('SELECT is_active FROM users WHERE id = $1', [f.headAccount])).rows[0].is_active;
    expect(active).toBe(true);
    expect((await service().getHistory(f.head)).map(h => h.transfer_to_church)).toEqual(['Biserica Harul', 'Biserica Speranța']);
  });
});
