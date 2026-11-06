import type { Pool, PoolClient } from 'pg';
import { Logger } from '../utils/logger';

const logger = new Logger('seniorPastorRole');

export const SENIOR_PASTOR_ROLE = 'senior_pastor';

type Db = Pool | PoolClient;

/**
 * Makes the Senior pastor role follow the "Pastor principal" pick on the church servants page:
 * the picked member's account gets it, but only while that account already holds the Pastor role (a sync never
 * grants leadership by itself: whoever holds the pick without Pastor loses Senior pastor on the next sync), every other account loses it, and each change is logged
 * as automatic. Reads the pick through the caller's client, so it sees that transaction's writes.
 * Returns the users whose roles changed, so the caller can drop their cached access.
 */
export async function syncSeniorPastorRole(db: Db, actorUserId: number | null): Promise<number[]> {
  const { rows: roleRows } = await db.query(
    'SELECT id, display_name FROM roles WHERE name = $1', [SENIOR_PASTOR_ROLE]
  );
  const role = roleRows[0];
  if (!role) {
    logger.warn(`Senior pastor role is missing: ${SENIOR_PASTOR_ROLE}`);
    return [];
  }

  const { rows: holderRows } = await db.query(
    `SELECT u.id FROM church_settings s
     JOIN users u ON u.member_id::text = s.setting_value
     WHERE s.setting_key = 'senior_pastor_member_id'
       AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles pr ON pr.id = ur.role_id WHERE ur.user_id = u.id AND pr.name = 'pastor')`
  );
  const holderId: number | null = holderRows[0]?.id ?? null;

  const log = (action: 'role_assigned' | 'role_revoked', userId: number) => db.query(
    `INSERT INTO access_audit_log (actor_user_id, action, target_user_id, target_role_id, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [actorUserId, action, userId, role.id,
      JSON.stringify({ roleName: role.display_name, automatic: true, reason: 'senior_pastor' })]
  );

  const changed: number[] = [];
  const revoked = await db.query(
    'DELETE FROM user_roles WHERE role_id = $1 AND user_id IS DISTINCT FROM $2 RETURNING user_id',
    [role.id, holderId]
  );
  for (const { user_id } of revoked.rows) {
    await log('role_revoked', user_id);
    changed.push(user_id);
  }

  if (holderId !== null) {
    const added = await db.query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [holderId, role.id, actorUserId]
    );
    if ((added.rowCount ?? 0) > 0) {
      await log('role_assigned', holderId);
      changed.push(holderId);
    }
  }
  return changed;
}
