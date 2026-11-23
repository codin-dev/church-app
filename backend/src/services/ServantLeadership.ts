import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { ForbiddenError } from '../utils/errors';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';

/** Who is acting, as the request knows them */
export interface ServantActor {
  id: number;
  roles: string[];
  isAdmin: boolean;
}

/** The access role a leading position (leads_church) goes with */
export const LEADER_ROLE = 'pastor';

/** The Pastor role's own name, as Utilizatori shows it (not the title of the servant type); neutral when the role is missing */
export async function leaderRoleLabel(roles: Pick<AccessRoleRepository, 'findByKey'> = new AccessRoleRepository()): Promise<string> {
  return (await roles.findByKey(LEADER_ROLE))?.displayName ?? 'de conducător';
}

export const leaderOnlyMessage = async () =>
  `Doar un utilizator cu rolul ${await leaderRoleLabel()} poate da sau scoate o poziție care conduce biserica`;

/**
 * Only a Pastor role holder may touch what leads the church: give or take a leading position, or change which
 * types lead. Until someone holds the role (a fresh install) an administrator may do it, and also while no
 * member holds a leading position (the Pastor role was assigned from Utilizatori, so nobody could otherwise pick the first leader).
 */
export async function mayManageLeaders(actor: ServantActor, accounts: ServantAccountRepository): Promise<boolean> {
  if (actor.roles.includes(LEADER_ROLE)) return true;
  if (!actor.isAdmin) return false;
  return !(await accounts.roleHolderExists(LEADER_ROLE)) || !(await accounts.leadingServantExists());
}

export async function assertMayManageLeaders(
  actor: ServantActor, accounts: ServantAccountRepository, message?: string
): Promise<void> {
  if (!(await mayManageLeaders(actor, accounts))) throw new ForbiddenError(message ?? await leaderOnlyMessage());
}

/**
 * Giving oneself a leading position is refused, with one exception: the administrator of a fresh install, where
 * nobody holds the Pastor role yet and nobody else could grant it. It is recorded in the access history with the
 * actor, and the confidential overview shows it as self-assigned.
 */
export async function maySelfGrantLeader(actor: ServantActor, accounts: ServantAccountRepository): Promise<boolean> {
  if (actor.roles.includes(LEADER_ROLE)) return false;
  return actor.isAdmin && !(await accounts.roleHolderExists(LEADER_ROLE));
}
