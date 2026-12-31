import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

const { sendRequestUpdate } = vi.hoisted(() => ({ sendRequestUpdate: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../repositories/NotificationQueueRepository', () => ({
  queue: { enqueue: sendRequestUpdate },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { AccountClaimReviewService } from '../AccountClaimReviewService';

const pg = new ThrowawayPostgres();
let db: Client;

const NOT_PENDING = 'Cererea nu mai este în așteptare.';

async function fixture(options: { memberEmail?: string | null; login?: string } = {}) {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  const member = (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, email, phone_number)
     VALUES ('Ana', 'Florescu', 'Florescu Ana', '1985-03-01', 'F', true, $1, '0722000001') RETURNING id`,
    [options.memberEmail === undefined ? 'ana@example.ro' : options.memberEmail]
  )).rows[0].id as number;
  const approver = (await db.query(
    `INSERT INTO users (email, password, is_active) VALUES ('secretar@example.ro', 'x', true) RETURNING id`
  )).rows[0].id as number;
  const pending = (await db.query(
    `INSERT INTO users (email, password, member_id, is_active, approval_status, claim_channel, claim_contact, claim_requested_at)
     VALUES ($1, 'x', $2, false, 'pending', 'phone', '+40722000001', '2026-11-16T09:00:00Z') RETURNING id`,
    [options.login ?? 'ana@example.ro', member]
  )).rows[0].id as number;
  return { member, approver, pending };
}

const userRow = async (id: number) =>
  (await db.query('SELECT is_active, approval_status FROM users WHERE id = $1', [id])).rows[0];
const roleNames = async (userId: number) => (await db.query(
  `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 ORDER BY r.name`, [userId]
)).rows.map(r => r.name);

describe.skipIf(!binDir)('AccountClaimReviewService', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());
  beforeEach(() => sendRequestUpdate.mockClear());

  it('lists pending claims with what the approver compares', async () => {
    const { member, pending } = await fixture();
    await db.query(`INSERT INTO users (email, password, is_active) VALUES ('old@example.ro', 'x', true)`);

    const list = await new AccountClaimReviewService().listPending();

    expect(list).toEqual([{
      userId: pending, memberId: member, memberName: 'Florescu Ana', channel: 'phone', contact: '+40722000001',
      login: 'ana@example.ro', memberEmail: 'ana@example.ro', memberPhone: '0722000001',
      requestedAt: new Date('2026-11-16T09:00:00Z').toISOString(), memberActive: true,
    }]);
  });

  it('approve activates the account and assigns the member role', async () => {
    const { approver, pending } = await fixture();

    await new AccountClaimReviewService().approve(approver, pending);

    expect(await userRow(pending)).toEqual({ is_active: true, approval_status: 'approved' });
    expect(await roleNames(pending)).toEqual(['member']);
  });

  it('approve writes the chosen email into a member file without a real email', async () => {
    const { member, approver, pending } = await fixture({ memberEmail: null, login: 'nou@example.ro' });

    await new AccountClaimReviewService().approve(approver, pending);

    expect((await db.query('SELECT email FROM members WHERE id = $1', [member])).rows[0].email).toBe('nou@example.ro');
    const audit = await db.query(
      `SELECT actor_user_id, source FROM audit_log WHERE entity_type = 'member' AND entity_id = $1 ORDER BY id DESC LIMIT 1`, [member]
    );
    expect(audit.rows[0]).toEqual({ actor_user_id: approver, source: 'account_claim' });
  });

  it('approve keeps a relative\'s email in the member file', async () => {
    const { member, approver, pending } = await fixture({ memberEmail: 'parinte@example.ro', login: 'nou@example.ro' });

    await new AccountClaimReviewService().approve(approver, pending);

    expect((await db.query('SELECT email FROM members WHERE id = $1', [member])).rows[0].email).toBe('parinte@example.ro');
  });

  it('approve sends the welcome email only for a real email login', async () => {
    const real = await fixture();
    await new AccountClaimReviewService().approve(real.approver, real.pending);
    await vi.waitFor(() => expect(sendRequestUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'ana@example.ro', subject: expect.stringContaining('Activare cont'), text: expect.stringContaining('/login') }), {}
    ));

    sendRequestUpdate.mockClear();
    const placeholder = await fixture({ memberEmail: null, login: '40722000001@temp.invalid' });
    await new AccountClaimReviewService().approve(placeholder.approver, placeholder.pending);
    expect(sendRequestUpdate).not.toHaveBeenCalled();
  });

  it('approve and reject refuse a request that is no longer pending', async () => {
    const { approver, pending } = await fixture();
    const service = new AccountClaimReviewService();
    await service.approve(approver, pending);

    await expect(service.approve(approver, pending)).rejects.toThrow(NOT_PENDING);
    await expect(service.reject(approver, pending)).rejects.toThrow(NOT_PENDING);
    expect(await userRow(pending)).toEqual({ is_active: true, approval_status: 'approved' });
  });

  it('two approvals at the same moment: one wins, the other is told it is no longer pending', async () => {
    const { approver, pending } = await fixture();
    const service = new AccountClaimReviewService();

    const results = await Promise.allSettled([service.approve(approver, pending), service.reject(approver, pending)]);

    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((results.find(r => r.status === 'rejected') as PromiseRejectedResult).reason.message).toBe(NOT_PENDING);
  });

  it('reject deletes the pending account and frees the member for a new claim', async () => {
    const { member, approver, pending } = await fixture();
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, 'h', NOW() + INTERVAL '1 hour')`, [pending]
    );

    await new AccountClaimReviewService().reject(approver, pending);

    expect((await db.query('SELECT 1 FROM users WHERE member_id = $1', [member])).rows).toHaveLength(0);
  });

  it('approve refuses a member who is no longer active, and reject still clears the request', async () => {
    const { member, approver, pending } = await fixture();
    await db.query(`UPDATE members SET member_status = 'deceased' WHERE id = $1`, [member]);
    const service = new AccountClaimReviewService();

    await expect(service.approve(approver, pending))
      .rejects.toThrow('Membrul nu mai este activ în evidență. Respinge cererea.');
    expect(await userRow(pending)).toEqual({ is_active: false, approval_status: 'pending' });

    await service.reject(approver, pending);
    expect((await db.query('SELECT 1 FROM users WHERE id = $1', [pending])).rows).toHaveLength(0);
  });

  it('approve refuses a deleted member', async () => {
    const { member, approver, pending } = await fixture();
    await db.query(`UPDATE members SET deleted = true WHERE id = $1`, [member]);
    await expect(new AccountClaimReviewService().approve(approver, pending))
      .rejects.toThrow('Membrul nu mai este activ în evidență. Respinge cererea.');
  });

  it('refuses an account that was never a claim', async () => {
    const { approver } = await fixture();
    await expect(new AccountClaimReviewService().reject(approver, approver)).rejects.toThrow(NOT_PENDING);
  });
});
