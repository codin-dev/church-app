import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';
import { Logger } from '../utils/logger';
import { invalidateAccess } from './accessCache';
import { ServantTypeRepository } from '../repositories/ServantTypeRepository';

const logger = new Logger('autoRoles');

type Db = Pool | PoolClient;

async function assignByKey(db: Db, userId: number, key: string): Promise<{ id: number; displayName: string } | null> {
  const { rows } = await db.query('SELECT id, display_name FROM roles WHERE name = $1', [key]);
  if (!rows[0]) {
    logger.warn(`Auto-assigned role is missing: ${key}`);
    return null;
  }
  const result = await db.query(
    `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, NULL)
     ON CONFLICT (user_id, role_id) DO NOTHING`,
    [userId, rows[0].id]
  );
  return (result.rowCount ?? 0) > 0 ? { id: rows[0].id, displayName: rows[0].display_name } : null;
}

/**
 * Roles given to a new account that claims its own member file: everyone gets Member. A leading position
 * (leads_church) gives NO leader role here: someone who can edit a member file could put their own contact on
 * the leader's file and claim it. The case is written to the access history (account_created, automatic) so an
 * administrator sees it and gives the Pastor role from the Users page. Runs on the caller's client, so it can
 * be part of the transaction that creates the account; errors propagate.
 */
export async function assignClaimRoles(db: Db, userId: number, churchPosition: string | null): Promise<void> {
  await assignByKey(db, userId, 'member');
  if (!churchPosition) return;
  const type = await new ServantTypeRepository().findByName(churchPosition.trim(), db);
  if (!type?.leads_church) return;
  await db.query(
    `INSERT INTO access_audit_log (actor_user_id, action, target_user_id, details) VALUES (NULL, 'account_created', $1, $2)`,
    [userId, JSON.stringify({ automatic: true, reason: 'self_claim', position: type.name, leaderRoleWithheld: true })]
  );
}

/** Same roles after an account claim has committed. Failures are logged and never block the claim. */
export async function autoAssignClaimRoles(userId: number, churchPosition: string | null): Promise<void> {
  try {
    await assignClaimRoles(pool, userId, churchPosition);
    invalidateAccess(userId);
  } catch (error) {
    logger.error('Failed to auto-assign roles on account claim', error as Error);
  }
}
