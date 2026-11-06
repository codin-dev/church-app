import { pool } from '../config/database';

/** A member a pastor gave one confidential letter to; has_account says whether they can sign in yet */
export interface ConfidentialReaderRow {
  member_id: number;
  name: string;
  has_account: boolean;
  granted_by_name: string | null;
  granted_at: Date;
}

const USER_NAME = (u: string, m: string) => `COALESCE(${m}.full_name, ${u}.display_name, ${u}.email)`;

/**
 * Who may read each confidential letter. The right belongs to the member, so an account the member makes later reads
 * the letter from then on.
 */
export class ConfidentialReaderRepository {
  async findLetter(letterId: number): Promise<{ is_confidential: boolean } | null> {
    const result = await pool.query(
      `SELECT t.is_confidential FROM letters l JOIN letter_types t ON t.id = l.letter_type_id WHERE l.id = $1`, [letterId]
    );
    return result.rows[0] ?? null;
  }

  async listForLetter(letterId: number): Promise<ConfidentialReaderRow[]> {
    const result = await pool.query(
      `SELECT r.member_id, m.full_name AS name,
              EXISTS (SELECT 1 FROM users u WHERE u.member_id = r.member_id AND u.is_active) AS has_account,
              ${USER_NAME('g', 'gm')} AS granted_by_name, r.granted_at
       FROM confidential_letter_readers r
       JOIN members m ON m.id = r.member_id
       LEFT JOIN users g ON g.id = r.granted_by
       LEFT JOIN members gm ON gm.id = g.member_id
       WHERE r.letter_id = $1
       ORDER BY name`,
      [letterId]
    );
    return result.rows;
  }

  async memberExists(memberId: number): Promise<boolean> {
    const result = await pool.query('SELECT 1 FROM members WHERE id = $1 AND deleted = false', [memberId]);
    return (result.rowCount ?? 0) > 0;
  }

  /** Whether an account of this member holds the Pastor role (pastors see everything already) */
  async memberIsPastor(memberId: number): Promise<boolean> {
    const result = await pool.query(
      `SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles ro ON ro.id = ur.role_id
       WHERE u.member_id = $1 AND ro.name = 'pastor'`,
      [memberId]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async add(letterId: number, memberId: number, grantedBy: number): Promise<void> {
    await pool.query(
      `INSERT INTO confidential_letter_readers (letter_id, member_id, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [letterId, memberId, grantedBy]
    );
  }

  async remove(letterId: number, memberId: number): Promise<void> {
    await pool.query('DELETE FROM confidential_letter_readers WHERE letter_id = $1 AND member_id = $2', [letterId, memberId]);
  }

  /** The letter that replaces another keeps who was allowed to read it */
  async copy(fromLetterId: number, toLetterId: number): Promise<void> {
    await pool.query(
      `INSERT INTO confidential_letter_readers (letter_id, member_id, granted_by, granted_at)
       SELECT $2, member_id, granted_by, granted_at FROM confidential_letter_readers WHERE letter_id = $1
       ON CONFLICT DO NOTHING`,
      [fromLetterId, toLetterId]
    );
  }
}
