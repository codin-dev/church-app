import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';

type Db = Pool | PoolClient;

/** The accounts side of a servant's position: who holds the Pastor role, and which account is whose. */
export class ServantAccountRepository {
  /** Whether an active account holds the role: on a fresh install nobody does yet */
  async roleHolderExists(roleKey: string, db: Db = pool): Promise<boolean> {
    const result = await db.query(
      `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id AND u.is_active
       WHERE r.name = $1 LIMIT 1`,
      [roleKey]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Whether any active registered member holds a position of a type that leads the church */
  async leadingServantExists(db: Db = pool): Promise<boolean> {
    const result = await db.query(
      `SELECT 1 FROM members m JOIN servant_types t ON t.name = m.church_position
       WHERE t.leads_church AND m.deleted = false AND m.is_registered_member = true LIMIT 1`
    );
    return (result.rowCount ?? 0) > 0;
  }

  async accountOfMember(memberId: number, db: Db = pool): Promise<number | null> {
    const result = await db.query('SELECT id FROM users WHERE member_id = $1', [memberId]);
    return result.rows[0]?.id ?? null;
  }

  /** Whether the account still has the temporary password it was created with */
  async hasTemporaryPassword(userId: number, db: Db = pool): Promise<boolean> {
    const result = await db.query('SELECT has_temporary_password FROM users WHERE id = $1', [userId]);
    return result.rows[0]?.has_temporary_password === true;
  }

  /** The Pastor role will be granted at the account's next password change (see TemporaryPassword) */
  async markLeaderRolePending(userId: number, db: Db = pool): Promise<void> {
    await db.query('UPDATE users SET leader_role_pending = true WHERE id = $1 AND has_temporary_password', [userId]);
  }

  /** The pending Pastor role is cancelled: a later decision (position removed, role revoked, relinked) wins */
  async clearLeaderRolePending(userId: number, db: Db = pool): Promise<void> {
    await db.query('UPDATE users SET leader_role_pending = false WHERE id = $1 AND leader_role_pending', [userId]);
  }

  async memberOfUser(userId: number, db: Db = pool): Promise<number | null> {
    const result = await db.query('SELECT member_id FROM users WHERE id = $1', [userId]);
    return result.rows[0]?.member_id ?? null;
  }

  /** Accounts of the members holding a position, deleted and unregistered members included */
  async accountsHoldingPosition(name: string, db: Db = pool): Promise<number[]> {
    const result = await db.query(
      'SELECT u.id FROM users u JOIN members m ON m.id = u.member_id WHERE m.church_position = $1', [name]);
    return result.rows.map(r => r.id);
  }
}
