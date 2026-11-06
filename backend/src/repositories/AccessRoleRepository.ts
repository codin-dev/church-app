import { PoolClient } from 'pg';
import { pool } from '../config/database';
import { initialsFor } from '../access/format';
import { ZONES, roleSummary, zoneStateFor } from '../access/zones';
import { ADMIN_ROLE } from '../access/checks';
import type { RoleDetailDto, RoleSummaryDto, WhoCanDto } from '../types/access';

const ROLE_SELECT = `
  SELECT r.id, r.name, r.display_name, r.description, r.is_system,
         (SELECT COUNT(*)::int FROM user_roles ur WHERE ur.role_id = r.id) AS user_count,
         COALESCE((SELECT array_agg(p.name ORDER BY p.name) FROM role_permissions rp
                   JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = r.id), '{}') AS permissions,
         COALESCE((SELECT json_agg(x) FROM (
                     SELECT u.id, COALESCE(m.full_name, u.display_name, u.email) AS name
                     FROM user_roles ur JOIN users u ON u.id = ur.user_id
                     LEFT JOIN members m ON m.id = u.member_id
                     WHERE ur.role_id = r.id
                     ORDER BY ur.assigned_at, u.id
                     LIMIT 4) x), '[]') AS sample
  FROM roles r`;

type RoleRow = {
  id: number; name: string; display_name: string; description: string | null; is_system: boolean;
  user_count: number; permissions: string[]; sample: { id: number; name: string }[];
};

function toDetail(row: RoleRow): RoleDetailDto {
  const isAdmin = row.name === ADMIN_ROLE;
  const perms = new Set(row.permissions);
  return {
    id: row.id,
    key: row.name,
    displayName: row.display_name,
    description: row.description,
    isSystem: row.is_system,
    isAdmin,
    userCount: row.user_count,
    sampleUsers: row.sample.map(u => ({ id: u.id, name: u.name, initials: initialsFor(u.name) })),
    summary: isAdmin ? 'Acces complet' : roleSummary(row.permissions),
    permissions: row.permissions,
    zones: ZONES.map(z => zoneStateFor(z, perms)),
  };
}

function toSummary(row: RoleRow): RoleSummaryDto {
  const { permissions: _p, zones: _z, ...summary } = toDetail(row);
  return summary;
}

export class AccessRoleRepository {
  async listSummaries(): Promise<RoleSummaryDto[]> {
    const { rows } = await pool.query(`${ROLE_SELECT} ORDER BY r.is_system DESC, r.id`);
    return rows.map(toSummary);
  }

  async findById(id: number): Promise<RoleDetailDto | null> {
    const { rows } = await pool.query(`${ROLE_SELECT} WHERE r.id = $1`, [id]);
    return rows[0] ? toDetail(rows[0]) : null;
  }

  async findByKey(key: string): Promise<{ id: number; key: string; displayName: string; isSystem: boolean } | null> {
    const { rows } = await pool.query('SELECT id, name, display_name, is_system FROM roles WHERE name = $1', [key]);
    return rows[0] ? { id: rows[0].id, key: rows[0].name, displayName: rows[0].display_name, isSystem: rows[0].is_system } : null;
  }

  async allKeys(): Promise<Set<string>> {
    const { rows } = await pool.query('SELECT name FROM roles');
    return new Set(rows.map(r => r.name));
  }

  async existsDisplayName(name: string, exceptId?: number): Promise<boolean> {
    const { rows } = await pool.query(
      'SELECT 1 FROM roles WHERE LOWER(display_name) = LOWER($1) AND ($2::int IS NULL OR id <> $2)',
      [name.trim(), exceptId ?? null]
    );
    return rows.length > 0;
  }

  /** Every permission name with its description. */
  async permissionCatalog(): Promise<Record<string, string>> {
    const { rows } = await pool.query('SELECT name, description FROM permissions ORDER BY name');
    return Object.fromEntries(rows.map(r => [r.name, r.description ?? r.name]));
  }

  async create(client: PoolClient, input: { key: string; displayName: string; description: string | null }): Promise<number> {
    const { rows } = await client.query(
      'INSERT INTO roles (name, display_name, description) VALUES ($1, $2, $3) RETURNING id',
      [input.key, input.displayName, input.description]
    );
    return rows[0].id;
  }

  async update(client: PoolClient, id: number, input: { displayName?: string; description?: string | null }): Promise<void> {
    await client.query(
      `UPDATE roles SET display_name = COALESCE($2, display_name),
                        description = CASE WHEN $3::boolean THEN $4 ELSE description END
       WHERE id = $1`,
      [id, input.displayName ?? null, input.description !== undefined, input.description ?? null]
    );
  }

  async setPermissions(client: PoolClient, roleId: number, permissions: string[]): Promise<void> {
    await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
    await client.query(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT $1, id FROM permissions WHERE name = ANY($2::text[])`,
      [roleId, permissions]
    );
  }

  /** Deletes the role and returns the ids of the users who had it. */
  async delete(client: PoolClient, id: number): Promise<number[]> {
    const { rows } = await client.query('SELECT user_id FROM user_roles WHERE role_id = $1 FOR UPDATE', [id]);
    await client.query('DELETE FROM roles WHERE id = $1', [id]);
    return rows.map(r => r.user_id);
  }

  /** Active users who hold the permission through a role; admins always appear, through the Admin role. */
  async whoCan(permission: string, description: string): Promise<WhoCanDto> {
    const { rows } = await pool.query(
      `SELECT u.id, COALESCE(m.full_name, u.display_name, u.email) AS name,
              json_agg(json_build_object('id', r.id, 'key', r.name, 'displayName', r.display_name) ORDER BY r.id) AS roles
       FROM users u
       LEFT JOIN members m ON m.id = u.member_id
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE u.is_active = true
         AND (r.name = 'admin' OR EXISTS (
               SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
               WHERE rp.role_id = r.id AND p.name = $1))
       GROUP BY u.id, m.full_name
       ORDER BY LOWER(COALESCE(m.full_name, u.display_name, u.email))`,
      [permission]
    );
    return { permission, description, people: rows.map(r => ({ userId: r.id, name: r.name, roles: r.roles })) };
  }
}
