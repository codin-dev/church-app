import type { PoolClient } from 'pg';
import { pool } from '../config/database';

/** An account activated online that waits for approval, with what the approver compares. */
export type PendingClaim = {
  userId: number;
  memberId: number;
  memberName: string;
  channel: 'email' | 'phone';
  /** The contact the claimant proved. */
  contact: string;
  /** The login the account will use. */
  login: string;
  memberEmail: string | null;
  memberPhone: string | null;
  requestedAt: string;
  /** False when the member left, died or was deleted after the claim: approval is refused then. */
  memberActive: boolean;
};

/** A pending claim locked for approval or rejection. */
export type LockedClaim = {
  channel: 'email' | 'phone';
  contact: string;
  userId: number;
  memberId: number;
  memberName: string;
  login: string;
  memberEmail: string | null;
  churchPosition: string | null;
  /** The member file is still an active, not deleted member (as the claim required). */
  memberActive: boolean;
};

export class AccountClaimReviewRepository {
  async listPending(): Promise<PendingClaim[]> {
    const { rows } = await pool.query(
      `SELECT u.id, u.member_id, m.full_name, u.claim_channel, u.claim_contact, u.email AS login,
              m.email AS member_email, m.phone_number, u.claim_requested_at,
              (m.deleted = false AND m.member_status = 'active') AS member_active
       FROM users u
       JOIN members m ON m.id = u.member_id
       WHERE u.approval_status = 'pending'
       ORDER BY u.claim_requested_at, u.id`
    );
    return rows.map(row => ({
      userId: row.id,
      memberId: row.member_id,
      memberName: row.full_name,
      channel: row.claim_channel,
      contact: row.claim_contact,
      login: row.login,
      memberEmail: row.member_email,
      memberPhone: row.phone_number,
      requestedAt: new Date(row.claim_requested_at).toISOString(),
      memberActive: row.member_active,
    }));
  }

  /** Locks the account while it is pending; null when it is not (approved, rejected, or never a claim). */
  async lockPending(client: PoolClient, userId: number): Promise<LockedClaim | null> {
    const { rows } = await client.query(
      `SELECT u.id, u.member_id, u.email AS login, u.claim_channel, u.claim_contact, m.full_name, m.email AS member_email, m.church_position,
              (m.deleted = false AND m.member_status = 'active') AS member_active
       FROM users u
       JOIN members m ON m.id = u.member_id
       WHERE u.id = $1 AND u.approval_status = 'pending'
       FOR UPDATE OF u`,
      [userId]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      userId: row.id,
      memberId: row.member_id,
      memberName: row.full_name,
      login: row.login,
      channel: row.claim_channel,
      contact: row.claim_contact,
      memberEmail: row.member_email,
      churchPosition: row.church_position,
      memberActive: row.member_active,
    };
  }

  async markApproved(client: PoolClient, userId: number): Promise<void> {
    await client.query(
      `UPDATE users SET is_active = true, approval_status = 'approved', updated_at = NOW() WHERE id = $1`,
      [userId]
    );
  }

  async setMemberEmail(client: PoolClient, memberId: number, email: string): Promise<void> {
    await client.query('UPDATE members SET email = $1, updated_at = NOW() WHERE id = $2', [email, memberId]);
  }

  /** Removes a pending account and what a pending account can have created (reset links). */
  async deletePending(client: PoolClient, userId: number): Promise<void> {
    await client.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId]);
    await client.query(`DELETE FROM users WHERE id = $1 AND approval_status = 'pending'`, [userId]);
  }
}
