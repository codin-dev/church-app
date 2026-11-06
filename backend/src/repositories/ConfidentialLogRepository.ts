import { pool } from '../config/database';

export type ReadAction = 'opened' | 'downloaded';
export type AccessChange = 'reader_added' | 'reader_removed' | 'type_marked' | 'type_unmarked';

export interface LetterReadRow {
  user_name: string | null;
  action: ReadAction;
  is_recipient: boolean;
  created_at: Date;
}

export interface AccessChangeRow {
  actor_name: string | null;
  action: AccessChange;
  target_name: string | null;
  letter_type_name: string | null;
  letter_id: number | null;
  letter_number: string | null;
  created_at: Date;
}

/** A user who holds the Pastor role, with who gave it and when (user_roles is filled on assignment and on invite) */
export interface PastorRow {
  user_id: number;
  name: string;
  assigned_at: Date | null;
  assigned_by: number | null;
  assigned_by_name: string | null;
  /** Given automatically when the account was claimed, from the member's position (access_audit_log) */
  given_on_claim: boolean;
}

// Within this window the same person opening the same letter again is not written down twice
const REPEAT_WINDOW = '10 minutes';

const USER_NAME = (u: string, m: string) => `COALESCE(${m}.full_name, ${u}.display_name, ${u}.email)`;

export class ConfidentialLogRepository {
  async recordRead(letterId: number, userId: number, action: ReadAction, isRecipient: boolean): Promise<void> {
    await pool.query(
      `INSERT INTO confidential_letter_reads (letter_id, user_id, action, is_recipient)
       SELECT $1::int, $2::int, $3::varchar, $4::boolean
       WHERE NOT EXISTS (
         SELECT 1 FROM confidential_letter_reads
         WHERE letter_id = $1 AND user_id = $2 AND action = $3 AND created_at > NOW() - INTERVAL '${REPEAT_WINDOW}')`,
      [letterId, userId, action, isRecipient]
    );
  }

  async readsFor(letterId: number): Promise<LetterReadRow[]> {
    const result = await pool.query(
      `SELECT ${USER_NAME('u', 'm')} AS user_name, r.action, r.is_recipient, r.created_at
       FROM confidential_letter_reads r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN members m ON m.id = u.member_id
       WHERE r.letter_id = $1
       ORDER BY r.created_at DESC`,
      [letterId]
    );
    return result.rows;
  }

  async recordAccessChange(
    actorId: number, action: AccessChange, target: { memberId?: number; letterTypeId?: number; letterId?: number }
  ): Promise<void> {
    await pool.query(
      `INSERT INTO confidential_access_log (actor_user_id, action, target_member_id, letter_type_id, letter_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [actorId, action, target.memberId ?? null, target.letterTypeId ?? null, target.letterId ?? null]
    );
  }

  async accessHistory(limit = 50): Promise<AccessChangeRow[]> {
    const result = await pool.query(
      `SELECT ${USER_NAME('a', 'am')} AS actor_name, l.action,
              COALESCE(rm.full_name, ${USER_NAME('t', 'tm')}) AS target_name,
              lt.name AS letter_type_name, l.letter_id, lr.letter_number, l.created_at
       FROM confidential_access_log l
       LEFT JOIN users a ON a.id = l.actor_user_id
       LEFT JOIN members am ON am.id = a.member_id
       LEFT JOIN users t ON t.id = l.target_user_id
       LEFT JOIN members tm ON tm.id = t.member_id
       LEFT JOIN members rm ON rm.id = l.target_member_id
       LEFT JOIN letter_types lt ON lt.id = l.letter_type_id
       LEFT JOIN letters lr ON lr.id = l.letter_id
       ORDER BY l.created_at DESC
       LIMIT $1`,
      [limit]
    );
    return result.rows;
  }

  async pastors(): Promise<PastorRow[]> {
    const result = await pool.query(
      `SELECT u.id AS user_id, ${USER_NAME('u', 'm')} AS name, ur.assigned_at, ur.assigned_by,
              ${USER_NAME('g', 'gm')} AS assigned_by_name,
              (ur.assigned_by IS NULL AND EXISTS (
                SELECT 1 FROM access_audit_log a
                WHERE a.target_user_id = u.id AND a.target_role_id = ur.role_id AND a.action = 'role_assigned'
                  AND a.actor_user_id IS NULL AND a.details->>'automatic' = 'true' AND a.details->>'reason' = 'church_position'
              )) AS given_on_claim
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id AND r.name = 'pastor'
       JOIN users u ON u.id = ur.user_id AND u.is_active
       LEFT JOIN members m ON m.id = u.member_id
       LEFT JOIN users g ON g.id = ur.assigned_by
       LEFT JOIN members gm ON gm.id = g.member_id
       ORDER BY name`
    );
    return result.rows;
  }
}
