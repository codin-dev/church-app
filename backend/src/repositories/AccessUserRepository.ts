import { PoolClient } from 'pg';
import { pool } from '../config/database';
import { displayNameFor, isPlaceholderEmail } from '../access/format';
import type { MemberOptionDto, RoleRef, UserListItemDto } from '../types/access';

const USER_SELECT = `
  SELECT u.id, u.email, u.is_active, u.approval_status, u.last_login_at, u.member_id, u.display_name,
         m.full_name AS member_name, m.phone_number,
         EXISTS (SELECT 1 FROM webauthn_credentials w WHERE w.user_id = u.id) AS has_passkey,
         COALESCE(
           json_agg(json_build_object('id', r.id, 'key', r.name, 'displayName', r.display_name) ORDER BY r.id)
             FILTER (WHERE r.id IS NOT NULL),
           '[]'
         ) AS roles
  FROM users u
  LEFT JOIN members m ON m.id = u.member_id
  LEFT JOIN user_roles ur ON ur.user_id = u.id
  LEFT JOIN roles r ON r.id = ur.role_id`;

type UserRow = {
  id: number; email: string; is_active: boolean; approval_status: 'pending' | 'approved'; last_login_at: Date | null; member_id: number | null;
  display_name: string | null; member_name: string | null; phone_number: string | null;
  has_passkey: boolean; roles: RoleRef[];
};

function toListItem(row: UserRow): UserListItemDto {
  return {
    id: row.id,
    name: displayNameFor(row),
    email: row.email,
    hasRealEmail: !isPlaceholderEmail(row.email),
    isActive: row.is_active,
    pendingApproval: row.approval_status === 'pending',
    lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
    memberId: row.member_id,
    phone: row.phone_number,
    roles: row.roles,
  };
}

export class AccessUserRepository {
  async list(): Promise<UserListItemDto[]> {
    const { rows } = await pool.query(
      `${USER_SELECT}
       GROUP BY u.id, m.full_name, m.phone_number
       ORDER BY LOWER(COALESCE(m.full_name, u.display_name, u.email))`
    );
    return rows.map(toListItem);
  }

  async findById(id: number): Promise<(UserListItemDto & { hasPasskey: boolean }) | null> {
    const { rows } = await pool.query(
      `${USER_SELECT} WHERE u.id = $1 GROUP BY u.id, m.full_name, m.phone_number`,
      [id]
    );
    if (!rows[0]) return null;
    return { ...toListItem(rows[0]), hasPasskey: rows[0].has_passkey };
  }

  async rolesWithPermissions(userId: number): Promise<{ ref: RoleRef; permissions: string[] }[]> {
    const { rows } = await pool.query(
      `SELECT r.id, r.name, r.display_name,
              COALESCE(array_agg(p.name) FILTER (WHERE p.name IS NOT NULL), '{}') AS permissions
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = $1
       GROUP BY r.id
       ORDER BY r.id`,
      [userId]
    );
    return rows.map(r => ({ ref: { id: r.id, key: r.name, displayName: r.display_name }, permissions: r.permissions }));
  }

  /** Returns false when the user already had the role. */
  async assignRole(client: PoolClient, userId: number, roleId: number, assignedBy: number | null): Promise<boolean> {
    const result = await client.query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [userId, roleId, assignedBy]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Returns false when the user did not have the role. */
  async revokeRole(client: PoolClient, userId: number, roleId: number): Promise<boolean> {
    const result = await client.query('DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2', [userId, roleId]);
    return (result.rowCount ?? 0) > 0;
  }

  async setActive(client: PoolClient, userId: number, active: boolean): Promise<void> {
    await client.query('UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1', [userId, active]);
  }

  /** Locks the active admins' rows so two admins cannot remove each other at the same time. */
  async countActiveAdminsForUpdate(client: PoolClient): Promise<number> {
    const { rows } = await client.query(
      `SELECT ur.user_id
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       JOIN users u ON u.id = ur.user_id
       WHERE r.name = 'admin' AND u.is_active = true
       FOR UPDATE OF ur, u`
    );
    return rows.length;
  }

  async createInvited(
    client: PoolClient,
    input: { email: string; memberId: number | null; displayName: string | null; passwordHash: string }
  ): Promise<number> {
    const { rows } = await client.query(
      `INSERT INTO users (email, password, member_id, display_name, is_active)
       VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [input.email, input.passwordHash, input.memberId, input.displayName]
    );
    return rows[0].id;
  }

  /** Cancels a pending Pastor role (see TemporaryPassword): a newer decision about this account wins */
  async clearLeaderRolePending(client: PoolClient, userId: number): Promise<void> {
    await client.query('UPDATE users SET leader_role_pending = false WHERE id = $1 AND leader_role_pending', [userId]);
  }

  async linkMember(client: PoolClient, userId: number, memberId: number): Promise<void> {
    await client.query('UPDATE users SET member_id = $2, updated_at = NOW() WHERE id = $1', [userId, memberId]);
  }

  /** Sets the sign-in address and keeps the linked member file on the same address. */
  async setEmail(client: PoolClient, userId: number, email: string): Promise<void> {
    const { rows } = await client.query(
      'UPDATE users SET email = $2, updated_at = NOW() WHERE id = $1 RETURNING member_id',
      [userId, email]
    );
    const memberId = rows[0]?.member_id;
    if (memberId) {
      await client.query('UPDATE members SET email = $2, updated_at = NOW() WHERE id = $1', [memberId, email]);
    }
  }

  async memberHasAccount(memberId: number): Promise<boolean> {
    const { rows } = await pool.query('SELECT 1 FROM users WHERE member_id = $1', [memberId]);
    return rows.length > 0;
  }

  async membersWithoutAccount(search: string): Promise<MemberOptionDto[]> {
    const { rows } = await pool.query(
      `SELECT m.id, m.full_name, m.email
       FROM members m
       WHERE m.deleted = false
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.member_id = m.id)
         AND ($1 = '' OR m.full_name ILIKE '%' || $1 || '%')
       ORDER BY m.full_name
       LIMIT 20`,
      [search.trim()]
    );
    return rows.map(r => ({ id: r.id, name: r.full_name, email: r.email }));
  }
}
