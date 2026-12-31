import { db } from '../access/transaction';
import { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';
import { User } from '../types';
import { contactAccountOwner, phoneDigitVariants } from '../utils/contactOwner';

/** A phone several accounts of equal rank share; it logs in to none of them. */
export interface SharedPhone {
  shared: User[];
}

export class UserRepository {
  async findByEmail(email: string): Promise<User | null> {
    const result = await db().query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    );
    return result.rows[0] || null;
  }

  /**
   * The one account a phone number logs in to (see contactAccountOwner): a registered
   * member's account before a dependent's, and none between equals (they use their email).
   * Never a guess among several by password, so a child listed with a parent's phone cannot
   * reach the parent's account, and the parent is not shut out by the child's.
   */
  async findByPhoneNumber(phoneNumber: string): Promise<User | SharedPhone | null> {
    const result = await pool.query(
      `SELECT u.*, m.is_registered_member
       FROM users u
       JOIN members m ON m.id = u.member_id
       WHERE m.deleted = false
         AND REGEXP_REPLACE(m.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])
       ORDER BY m.is_registered_member DESC, u.id
       LIMIT 20`,
      [phoneDigitVariants(phoneNumber)]
    );
    const accounts = result.rows as Array<User & { is_registered_member: boolean }>;
    const owner = contactAccountOwner(accounts);
    if (owner !== 'shared') return owner;
    const registered = accounts.filter(account => account.is_registered_member);
    return { shared: registered.length > 0 ? registered : accounts };
  }

  /** `shared` when the phone belongs to several accounts of equal rank: they log in by email. */
  async findByEmailOrPhone(identifier: string): Promise<User | SharedPhone | null> {
    // Try to find by email first
    let user: User | SharedPhone | null = await this.findByEmail(identifier);

    // If not found and identifier looks like a phone number, try phone search
    if (!user && /^[\d+\s()-]+$/.test(identifier)) {
      user = await this.findByPhoneNumber(identifier);
    }

    return user;
  }

  async findById(id: number): Promise<User | null> {
    const result = await pool.query(
      'SELECT * FROM users WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findByMemberId(memberId: number): Promise<User | null> {
    const result = await pool.query(
      'SELECT * FROM users WHERE member_id = $1',
      [memberId]
    );
    return result.rows[0] || null;
  }

  /** Pass `db` to create the account inside the caller's transaction. */
  async create(
    email: string,
    hashedPassword: string,
    memberId?: number,
    db: Pool | PoolClient = pool,
    temporary: { leaderRolePending: boolean } | null = null
  ): Promise<User> {
    const userResult = await db.query(
      `INSERT INTO users (email, password, member_id, is_active, has_temporary_password, leader_role_pending)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [email, hashedPassword, memberId || null, true, temporary !== null, temporary?.leaderRolePending ?? false]
    );

    return userResult.rows[0];
  }

  async getUserRolesAndPermissions(userId: number) {
    const result = await pool.query(
      `SELECT
        r.name as role_name,
        ARRAY_AGG(DISTINCT p.name) as permissions
      FROM users u
      JOIN user_roles ur ON u.id = ur.user_id
      JOIN roles r ON ur.role_id = r.id
      LEFT JOIN role_permissions rp ON r.id = rp.role_id
      LEFT JOIN permissions p ON rp.permission_id = p.id
      WHERE u.id = $1
      GROUP BY r.name`,
      [userId]
    );

    const roles = result.rows.map(row => row.role_name);
    const permissionsSet = new Set<string>();

    result.rows.forEach(row => {
      if (row.permissions) {
        row.permissions.forEach((perm: string) => {
          if (perm) permissionsSet.add(perm);
        });
      }
    });

    return {
      roles,
      permissions: Array.from(permissionsSet),
    };
  }

  async getAccessState(userId: number): Promise<{ isActive: boolean; sessionsRevokedAt: Date | null } | null> {
    const result = await pool.query(
      'SELECT is_active, sessions_revoked_at FROM users WHERE id = $1',
      [userId]
    );
    const row = result.rows[0];
    return row ? { isActive: row.is_active, sessionsRevokedAt: row.sessions_revoked_at } : null;
  }

  async touchLastLogin(userId: number): Promise<void> {
    await db().query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [userId]);
  }

  async markSessionsRevoked(userId: number): Promise<void> {
    await pool.query('UPDATE users SET sessions_revoked_at = NOW() WHERE id = $1', [userId]);
  }

  async assignRole(userId: number, roleId: number, assignedBy: number): Promise<void> {
    await pool.query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [userId, roleId, assignedBy]
    );
  }

  async removeRole(userId: number, roleId: number): Promise<void> {
    await pool.query(
      'DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2',
      [userId, roleId]
    );
  }
}
