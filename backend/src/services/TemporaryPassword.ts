import type { PoolClient } from 'pg';
import { invalidateAccess } from '../access/accessCache';
import { inTransaction } from '../access/transaction';
import { syncSeniorPastorRole } from '../access/seniorPastorRole';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessUserRepository } from '../repositories/AccessUserRepository';
import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { LEADER_ROLE, ServantActor, leaderRoleLabel, mayManageLeaders } from './ServantLeadership';

/** The leading position a member holds right now, if any (a deleted member holds none) */
async function leadingPosition(client: PoolClient, memberId: number): Promise<string | null> {
  const { rows } = await client.query(
    `SELECT t.name FROM members m JOIN servant_types t ON t.name = m.church_position
     WHERE m.id = $1 AND m.deleted = false AND t.leads_church`,
    [memberId]
  );
  return rows[0]?.name ?? null;
}

/**
 * Whether a new account for this member should bring the Pastor role once its password is changed: the member
 * leads the church and the one creating the account may manage leaders. Anyone else with the right to create
 * accounts also learns the temporary password, so for them the role is never granted automatically.
 */
export async function leaderRolePendingFor(
  client: PoolClient, actor: ServantActor, memberId: number, accounts = new ServantAccountRepository()
): Promise<{ pending: boolean; leads: boolean }> {
  if (!(await leadingPosition(client, memberId))) return { pending: false, leads: false };
  return { pending: await mayManageLeaders(actor, accounts), leads: true };
}

/** What the one who reads out the temporary password should also tell the leader about the role; null for anyone else */
export async function roleNoteFor(status: { pending: boolean; leads: boolean }): Promise<string | null> {
  if (!status.leads) return null;
  const title = await leaderRoleLabel();
  return status.pending
    ? `Membrul conduce biserica: rolul ${title} se acordă automat la prima schimbare a parolei. Spune-i să și-o schimbe la prima autentificare.`
    : `Membrul conduce biserica, dar rolul ${title} nu se acordă automat: trebuie să-l acorde din Utilizatori cineva care poate gestiona conducătorii.`;
}

/**
 * Sets a new password and ends the temporary state in one transaction. When the account was created with the
 * Pastor role pending and the member still holds a leading position, the role is granted now, through the same
 * access history, and the Senior pastor role follows if this member is the pick.
 * Returns whether the Pastor role was granted.
 */
export async function setPasswordAndGrantPendingRole(userId: number, hashedPassword: string, onChange?: () => Promise<void>): Promise<boolean> {
  let granted = false;
  let changed: number[] = [];
  await inTransaction(async client => {
    const { rows } = await client.query(
      'SELECT member_id, leader_role_pending FROM users WHERE id = $1 FOR UPDATE', [userId]
    );
    const account = rows[0];
    await client.query(
      `UPDATE users SET password = $1, has_temporary_password = false, leader_role_pending = false,
         updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [hashedPassword, userId]
    );
    await onChange?.();
    if (!account?.leader_role_pending || account.member_id === null) return;
    const position = await leadingPosition(client, account.member_id);
    const role = position ? await new AccessRoleRepository().findByKey(LEADER_ROLE) : null;
    if (!position || !role) return;
    if (!(await new AccessUserRepository().assignRole(client, userId, role.id, null))) return;
    await new AccessAuditRepository().insert(client, {
      actorUserId: null, action: 'role_assigned', targetUserId: userId, targetRoleId: role.id,
      details: { roleName: role.displayName, reason: 'church_position', position, automatic: true, afterPasswordChange: true },
    });
    granted = true;
    changed = await syncSeniorPastorRole(client, null);
  });
  if (granted) invalidateAccess(userId);
  changed.forEach(invalidateAccess);
  return granted;
}
