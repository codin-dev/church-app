import { PoolClient } from 'pg';
import { ADMIN_ROLE } from '../access/checks';
import { SENIOR_PASTOR_ROLE } from '../access/seniorPastorRole';
import { LEADER_ROLE } from './ServantLeadership';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';

const logger = new Logger('memberStatusAccounts');

/** Accounts that run the church: a member status change by someone else must not lock them out */
const PROTECTED_ROLES = [ADMIN_ROLE, LEADER_ROLE, SENIOR_PASTOR_ROLE];
const LAST_ADMIN = 'Trebuie să rămână cel puțin un administrator activ.';

const roleNames = async (client: PoolClient, userId: number): Promise<string[]> => (await client.query(
  'SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1', [userId]
)).rows.map(r => r.name);

const activeAdminCount = async (client: PoolClient): Promise<number> => (await client.query(
  `SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
   WHERE r.name = $1 AND u.is_active = true FOR UPDATE OF ur, u`, [ADMIN_ROLE]
)).rowCount ?? 0;

/**
 * Blocks the active accounts of a member who is no longer active. Only an administrator blocks an account
 * with the admin, pastor or senior pastor role (from the access page it also needs an administrator), the last
 * active administrator is never blocked, and nobody blocks their own account this way.
 */
export async function blockAccountsOfMember(
  client: PoolClient, audit: AccessAuditRepository, memberId: number, actorId: number, memberStatus: string
): Promise<number[]> {
  const actorIsAdmin = (await roleNames(client, actorId)).includes(ADMIN_ROLE);
  const accounts = (await client.query(
    'SELECT id FROM users WHERE member_id = $1 AND is_active = true FOR UPDATE', [memberId]
  )).rows.map(r => r.id as number);

  const blocked: number[] = [];
  for (const accountId of accounts) {
    const roles = await roleNames(client, accountId);
    if (accountId === actorId || (!actorIsAdmin && roles.some(r => PROTECTED_ROLES.includes(r)))) {
      logger.info('Account kept active at a member status change', { accountUserId: accountId, memberId, actorId });
      continue;
    }
    if (roles.includes(ADMIN_ROLE) && await activeAdminCount(client) <= 1) throw new ValidationError(LAST_ADMIN);
    await client.query('UPDATE users SET is_active = false WHERE id = $1', [accountId]);
    await audit.insert(client, {
      actorUserId: actorId, action: 'user_deactivated', targetUserId: accountId, details: { memberStatus },
    });
    blocked.push(accountId);
  }
  return blocked;
}

/**
 * Reactivates the accounts of a member who is active again, but only those this flow blocked: the last
 * activation change on the account is a deactivation made by a member status change. An account an
 * administrator deactivated, or one whose owner withdrew consent, stays as it is.
 */
export async function reactivateAccountsOfMember(
  client: PoolClient, audit: AccessAuditRepository, memberId: number, actorId: number, memberStatus: string
): Promise<number[]> {
  const { rows } = await client.query(
    `UPDATE users u SET is_active = true
     WHERE u.member_id = $1 AND u.is_active = false AND u.gdpr_consent_withdrawn IS NOT TRUE
       AND (SELECT l.action = 'user_deactivated' AND l.details ? 'memberStatus' FROM access_audit_log l
            WHERE l.target_user_id = u.id AND l.action IN ('user_deactivated', 'user_reactivated')
            ORDER BY l.id DESC LIMIT 1) IS TRUE
     RETURNING u.id`,
    [memberId]
  );
  for (const { id } of rows) {
    await audit.insert(client, { actorUserId: actorId, action: 'user_reactivated', targetUserId: id, details: { memberStatus } });
  }
  return rows.map(r => r.id as number);
}

export interface AccountImpact {
  email: string;
  /** What the change does to this account: blocked, kept active (protected or own account), reactivated, or nothing */
  effect: 'blocked' | 'kept' | 'reactivated' | 'none';
}

/**
 * What a status change would do to the member's accounts, by the same rules as the two functions above,
 * without changing anything: shown to the person before they confirm.
 */
export async function previewAccountsOfMember(
  db: Pick<PoolClient, 'query'>, memberId: number, actorId: number, status: string
): Promise<AccountImpact[]> {
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.is_active,
       (u.gdpr_consent_withdrawn IS NOT TRUE AND (SELECT l.action = 'user_deactivated' AND l.details ? 'memberStatus'
          FROM access_audit_log l WHERE l.target_user_id = u.id AND l.action IN ('user_deactivated', 'user_reactivated')
          ORDER BY l.id DESC LIMIT 1) IS TRUE) AS blocked_by_status
     FROM users u WHERE u.member_id = $1 ORDER BY u.id`,
    [memberId]
  );
  const actorIsAdmin = (await roleNames(db as PoolClient, actorId)).includes(ADMIN_ROLE);
  const result: AccountImpact[] = [];
  for (const row of rows) {
    let effect: AccountImpact['effect'] = 'none';
    if (status === 'active') {
      if (!row.is_active && row.blocked_by_status) effect = 'reactivated';
    } else if (row.is_active) {
      const roles = await roleNames(db as PoolClient, row.id);
      effect = row.id === actorId || (!actorIsAdmin && roles.some(r => PROTECTED_ROLES.includes(r))) ? 'kept' : 'blocked';
    }
    result.push({ email: row.email, effect });
  }
  return result;
}
