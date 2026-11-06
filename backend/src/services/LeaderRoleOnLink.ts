import type { PoolClient } from 'pg';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessUserRepository } from '../repositories/AccessUserRepository';
import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { ServantTypeRepository } from '../repositories/ServantTypeRepository';
import { LEADER_ROLE, ServantActor, mayManageLeaders, maySelfGrantLeader } from './ServantLeadership';

export interface LeaderRoleOnLinkDeps {
  types: Pick<ServantTypeRepository, 'findByMemberId'>;
  accounts: ServantAccountRepository;
  users: Pick<AccessUserRepository, 'assignRole'>;
  roles: Pick<AccessRoleRepository, 'findByKey'>;
  audit: Pick<AccessAuditRepository, 'insert'>;
}

export const defaultLeaderRoleOnLinkDeps = (): LeaderRoleOnLinkDeps => ({
  types: new ServantTypeRepository(),
  accounts: new ServantAccountRepository(),
  users: new AccessUserRepository(),
  roles: new AccessRoleRepository(),
  audit: new AccessAuditRepository(),
});

/**
 * An account tied to a member who already holds a leading position gets the Pastor role, but only when the actor
 * may manage leaders (and may give it to themselves, if it is their own account), and the account no longer has a
 * temporary password. With a temporary password nothing is granted now: the role is left pending for the password change.
 * Runs on the caller's transaction and logs through the same access history as the servants flow.
 * Returns whether the role was newly granted.
 */
export async function grantLeaderRoleOnLink(
  client: PoolClient, actor: ServantActor, userId: number, memberId: number, deps: LeaderRoleOnLinkDeps
): Promise<boolean> {
  const type = await deps.types.findByMemberId(memberId, client);
  if (!type?.leads_church) return false;
  if (!(await mayManageLeaders(actor, deps.accounts))) return false;
  if (userId === actor.id && !(await maySelfGrantLeader(actor, deps.accounts))) return false;
  // While the password is temporary, more than the person may know it: the role waits for the password change
  // (see TemporaryPassword), and only an authorised actor leaves it pending
  if (await deps.accounts.hasTemporaryPassword(userId, client)) {
    await deps.accounts.markLeaderRolePending(userId, client);
    return false;
  }
  const role = await deps.roles.findByKey(LEADER_ROLE);
  if (!role) return false;
  if (!(await deps.users.assignRole(client, userId, role.id, actor.id))) return false;
  await deps.audit.insert(client, {
    actorUserId: actor.id, action: 'role_assigned', targetUserId: userId, targetRoleId: role.id,
    details: { roleName: role.displayName, reason: 'church_position', position: type.name },
  });
  return true;
}
