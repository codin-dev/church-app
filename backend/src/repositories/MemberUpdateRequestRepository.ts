import { PoolClient } from 'pg';
import { pool } from '../config/database';

export type Channel = 'sms' | 'email' | 'whatsapp';

export interface MemberContactRow {
  id: number;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone_number: string | null;
  email: string | null;
}

export interface AccountStateRow {
  approval_status: 'pending' | 'approved';
  is_active: boolean;
}

export interface ContactSharerRow {
  id: number;
  is_registered_member: boolean;
  has_account: boolean;
}

/** The member_update_requests log, and what the request needs to know about members and accounts. */
export class MemberUpdateRequestRepository {
  async findMember(id: number): Promise<MemberContactRow | null> {
    const result = await pool.query(
      `SELECT id, first_name, last_name, full_name, phone_number, email FROM members WHERE id = $1 AND deleted = false`,
      [id]
    );
    return result.rows[0] ?? null;
  }

  async accountOf(memberId: number): Promise<AccountStateRow | null> {
    const result = await pool.query(
      'SELECT approval_status, is_active FROM users WHERE member_id = $1 ORDER BY id LIMIT 1',
      [memberId]
    );
    return result.rows[0] ?? null;
  }

  /** Active members listed with this phone (any stored form of its digits) */
  async phoneSharers(digitVariants: string[]): Promise<ContactSharerRow[]> {
    const result = await pool.query(
      `SELECT m.id, m.is_registered_member, EXISTS (SELECT 1 FROM users u WHERE u.member_id = m.id) AS has_account
       FROM members m
       WHERE m.deleted = false AND m.member_status = 'active'
         AND REGEXP_REPLACE(m.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])`,
      [digitVariants]
    );
    return result.rows;
  }

  async emailSharers(email: string): Promise<ContactSharerRow[]> {
    const result = await pool.query(
      `SELECT m.id, m.is_registered_member, EXISTS (SELECT 1 FROM users u WHERE u.member_id = m.id) AS has_account
       FROM members m
       WHERE m.deleted = false AND m.member_status = 'active' AND LOWER(BTRIM(m.email)) = LOWER(BTRIM($1))`,
      [email]
    );
    return result.rows;
  }

  async record(memberId: number, channels: Channel[], sentBy: number | null, client: PoolClient): Promise<void> {
    await client.query(
      `INSERT INTO member_update_requests (member_id, channel, sent_by) SELECT $1, UNNEST($2::text[]), $3`,
      [memberId, channels, sentBy]
    );
  }

  /** The latest sending, with every channel it went out on (one sending shares one sent_at) */
  async lastRequest(memberId: number): Promise<{ sentAt: string; channels: Channel[] } | null> {
    const result = await pool.query(
      `SELECT sent_at, ARRAY_AGG(channel ORDER BY channel) AS channels
       FROM member_update_requests WHERE member_id = $1
       GROUP BY sent_at ORDER BY sent_at DESC LIMIT 1`,
      [memberId]
    );
    const row = result.rows[0];
    return row ? { sentAt: new Date(row.sent_at).toISOString(), channels: row.channels } : null;
  }
}
