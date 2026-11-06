import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { ServantTypeRepository } from '../repositories/ServantTypeRepository';
import { ValidationError } from '../utils/errors';
import { DocumentSignatoriesService } from './DocumentSignatoriesService';
import { ServantActor, assertMayManageLeaders, leaderRoleLabel } from './ServantLeadership';
import { loadLeaderWords } from './leaderWords';
import { withMain } from '../utils/leaderWords';

const stillLeads = async () =>
  `Membrul are o poziție care conduce biserica sau este ${withMain((await loadLeaderWords()).the)}. Scoateți-l întâi din lista de slujitori, la Slujitori biserică, apoi încercați din nou`;
const contactOfLeader = async () =>
  `Doar un utilizator cu rolul ${await leaderRoleLabel()} poate schimba emailul sau telefonul unui slujitor care conduce biserica și nu are încă cont`;

/**
 * What editing or deleting a member file must not do to a leader: take them off the servants list with the Pastor
 * role still on the account (that goes through the servants flow, which keeps the guards and the revoke in one
 * path), or move the contact an account is claimed from before the leader has an account.
 */
export class MemberLeaderGuard {
  constructor(
    private types = new ServantTypeRepository(),
    private accounts = new ServantAccountRepository(),
    private signatories = new DocumentSignatoriesService()
  ) {}

  /** Unregistering or deleting a member removes them from the servants list */
  async assertCanLeaveList(memberId: number): Promise<void> {
    const type = await this.types.findByMemberId(memberId);
    if (type?.leads_church || await this.signatories.isSeniorPastor(memberId)) throw new ValidationError(await stillLeads());
  }

  /** Whoever claims the account with that contact becomes the leader's account, which an administrator then gives the Pastor role; only who may manage leaders may change the contact */
  async assertMayChangeContact(actor: ServantActor, memberId: number): Promise<void> {
    const type = await this.types.findByMemberId(memberId);
    if (!type?.leads_church) return;
    if ((await this.accounts.accountOfMember(memberId)) !== null) return;
    await assertMayManageLeaders(actor, this.accounts, await contactOfLeader());
  }
}
