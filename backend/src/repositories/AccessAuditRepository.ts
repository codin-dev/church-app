import { PoolClient } from 'pg';
import { pool } from '../config/database';
import type { NewAuditEntry } from '../types/access';
import type { AccessAuditRow } from '../access/accessHistory';

const PERSON_NAME = (alias: string, member: string) => `COALESCE(${member}.full_name, ${alias}.display_name, ${alias}.email)`;

export class AccessAuditRepository {
  async insert(client: PoolClient, entry: NewAuditEntry): Promise<void> {
    await client.query(
      `INSERT INTO access_audit_log (actor_user_id, action, target_user_id, target_role_id, details)
       VALUES ($1, $2, $3, $4, $5)`,
      [entry.actorUserId, entry.action, entry.targetUserId ?? null, entry.targetRoleId ?? null,
        JSON.stringify(entry.details ?? {})]
    );
  }

  /**
   * Changes to the role itself and who was given or lost it, newest first. An invitation gives
   * its roles in one entry with no target role: it is found by the role's id, or by its name for
   * invitations written before the ids were recorded.
   */
  forRole(roleId: number, limit: number, beforeId?: number): Promise<AccessAuditRow[]> {
    return this.page(
      `(l.target_role_id = $1 OR (l.action = 'user_invited' AND (
         l.details -> 'roleIds' @> jsonb_build_array($1::int)
         OR l.details -> 'roleNames' ? (SELECT display_name FROM roles WHERE id = $1))))`,
      roleId, limit, beforeId
    );
  }

  /** Everything done to the account: roles, invitation, deactivation, sessions, newest first. */
  forUser(userId: number, limit: number, beforeId?: number): Promise<AccessAuditRow[]> {
    return this.page('l.target_user_id = $1', userId, limit, beforeId);
  }

  private async page(where: string, id: number, limit: number, beforeId?: number): Promise<AccessAuditRow[]> {
    const { rows } = await pool.query(
      `SELECT l.id, l.action, l.details, l.created_at,
              ${PERSON_NAME('a', 'am')} AS actor_name,
              ${PERSON_NAME('t', 'tm')} AS target_name
       FROM access_audit_log l
       LEFT JOIN users a ON a.id = l.actor_user_id
       LEFT JOIN members am ON am.id = a.member_id
       LEFT JOIN users t ON t.id = l.target_user_id
       LEFT JOIN members tm ON tm.id = t.member_id
       WHERE ${where}
         AND ($3::int IS NULL OR l.id < $3)
       ORDER BY l.id DESC
       LIMIT $2`,
      [id, limit, beforeId ?? null]
    );
    return rows;
  }
}
