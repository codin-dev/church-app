import { syncSeniorPastorRole } from '../access/seniorPastorRole';
import { invalidateAccess } from '../access/accessCache';
import { withAuditActor } from '../audit/actor';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessUserRepository } from '../repositories/AccessUserRepository';
import { MemberRepository } from '../repositories/MemberRepository';
import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { ServantTypeRepository } from '../repositories/ServantTypeRepository';
import { ValidationError } from '../utils/errors';
import { DocumentSignatoriesService } from './DocumentSignatoriesService';
import { LEADER_ROLE, ServantActor, assertMayManageLeaders, maySelfGrantLeader } from './ServantLeadership';
import { ServantTypeService } from './ServantTypeService';
import { loadLeaderWords } from './leaderWords';
import { withMain } from '../utils/leaderWords';

/** One row of the servants list; the last four fields are present only when the viewer may manage leaders */
export interface ServantListItem {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  church_position: string;
  email: string | null;
  phone_number: string | null;
  gender: 'M' | 'F';
  signs_documents: boolean;
  leads_church: boolean;
  leaderWithoutRole?: boolean;
  /** Only on a flagged leader */
  accountUserId?: number;
  leaderRoleName?: string | null;
  /** The role was left pending: it comes with the account's first password change */
  rolePendingPasswordChange?: boolean;
}

const SELF_GRANT_MESSAGE = 'Nu vă puteți da singur o poziție care conduce biserica';

/**
 * Gives a member a servant type, or takes it away. A leading type (leads_church) and the Pastor role go together:
 * the member's account gets the role with the position and loses it when the position goes, in the same
 * transaction, and each change is written to the access history with the actor.
 */
export class ServantPositionService {
  constructor(
    private members = new MemberRepository(),
    private types = new ServantTypeService(),
    private typeRepository = new ServantTypeRepository(),
    private accounts = new ServantAccountRepository(),
    private signatories = new DocumentSignatoriesService(),
    private users = new AccessUserRepository(),
    private roles: Pick<AccessRoleRepository, 'findByKey'> = new AccessRoleRepository(),
    private audit = new AccessAuditRepository()
  ) {}

  /**
   * The servants. With `withRoleFlags` (only for who may manage leaders) each leader that has an account without
   * the Pastor role is flagged: the role is never given automatically then, an administrator gives it from Utilizatori.
   * The account and role name are added only to a flagged leader, and never when the flags are not asked for.
   */
  async listServants(withRoleFlags: boolean): Promise<ServantListItem[]> {
    const rows = await this.members.findAllServants(LEADER_ROLE);
    const roleName = withRoleFlags ? (await this.roles.findByKey(LEADER_ROLE))?.displayName ?? null : null;
    return rows.map(({ account_user_id, has_leader_role, leader_role_pending, ...servant }): ServantListItem => {
      if (!withRoleFlags) return servant as ServantListItem;
      const leaderWithoutRole = servant.leads_church === true && account_user_id != null && has_leader_role !== true;
      if (!leaderWithoutRole) return { ...servant, leaderWithoutRole: false } as ServantListItem;
      return {
        ...servant, leaderWithoutRole: true, accountUserId: account_user_id, leaderRoleName: roleName,
        rolePendingPasswordChange: leader_role_pending === true,
      } as ServantListItem;
    });
  }

  /** `position` null removes the member from the servants list */
  async setPosition(actor: ServantActor, memberId: number, position: string | null): Promise<{ roleWithheldMessage?: string }> {
    const member = await this.members.findByIdIncludingDeleted(memberId);
    if (!member) throw new ValidationError('Membrul nu există');
    // A deleted or unregistered member can still be taken off the list (and lose the role); only giving needs an active one
    if (position && member.deleted) throw new ValidationError('Membrul nu există sau a fost șters');
    if (position && !member.is_registered_member) {
      throw new ValidationError('Doar membrii înregistrați activi pot fi desemnați ca slujitori');
    }

    // The position must be a servant type, and the type says who may hold it (not when removing)
    const type = position ? await this.types.assertMemberCanHold(position, member.gender) : null;
    const previous = await this.typeRepository.findByMemberId(memberId);

    // The senior pastor stops being one only after the admin picks another one,
    // and cannot move to a type that does not lead the church and sign documents.
    const keepsPastor = type?.signs_documents === true && type.leads_church === true;
    if (!keepsPastor && await this.signatories.isSeniorPastor(memberId)) {
      const words = await loadLeaderWords();
      throw new ValidationError(`Este ${withMain(words.the)}. Alegeți întâi alt ${withMain(words.lower)} la Semnatari documente`);
    }

    const wasLeader = previous?.leads_church === true;
    const isLeader = type?.leads_church === true;
    if (wasLeader || isLeader) {
      await assertMayManageLeaders(actor, this.accounts);
      if (isLeader && !wasLeader && (await this.accounts.memberOfUser(actor.id)) === memberId
        && !(await maySelfGrantLeader(actor, this.accounts))) {
        throw new ValidationError(SELF_GRANT_MESSAGE);
      }
    }

    const accountId = await this.accounts.accountOfMember(memberId);
    const role = accountId !== null && wasLeader !== isLeader ? await this.roles.findByKey(LEADER_ROLE) : null;

    // While the account still has its temporary password the role is not given now, whoever else may know it:
    // it is left pending (the actor may manage leaders) and granted at the password change, unless the position
    // is removed, the role revoked or the account relinked before that
    const withheld = isLeader && role !== null && accountId !== null && await this.accounts.hasTemporaryPassword(accountId);

    let changed: number[] = [];
    await withAuditActor({ userId: actor.id, source: 'church_servants' }, async client => {
      await this.members.updateChurchPosition(memberId, type?.name ?? null, actor.id, client);
      if (!role || accountId === null) return;
      const details = { roleName: role.displayName, reason: 'church_position', position: type?.name ?? previous?.name ?? null };
      if (isLeader) {
        if (withheld) {
          // The actor passed assertMayManageLeaders above: the role comes with the password change
          await this.accounts.markLeaderRolePending(accountId, client);
          return;
        }
        if (await this.users.assignRole(client, accountId, role.id, actor.id)) {
          await this.audit.insert(client, {
            actorUserId: actor.id, action: 'role_assigned', targetUserId: accountId, targetRoleId: role.id, details,
          });
        }
      } else {
        // The member stops leading: a pending grant at the password change is cancelled with the role
        await this.accounts.clearLeaderRolePending(accountId, client);
        if (await this.users.revokeRole(client, accountId, role.id)) {
          await this.audit.insert(client, {
            actorUserId: actor.id, action: 'role_revoked', targetUserId: accountId, targetRoleId: role.id, details,
          });
        }
      }
      // The Senior pastor role follows the Pastor role
      changed = await syncSeniorPastorRole(client, actor.id);
    });
    if (accountId !== null) invalidateAccess(accountId);
    changed.forEach(invalidateAccess);
    if (!withheld) return {};
    return { roleWithheldMessage: `Rolul ${role.displayName} nu a fost acordat încă: contul are parola temporară. Îl primește automat când își schimbă parola` };
  }
}
