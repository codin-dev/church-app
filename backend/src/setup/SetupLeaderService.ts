import { withAuditActor } from '../audit/actor';
import { invalidateAccess } from '../access/accessCache';
import { syncSeniorPastorRole } from '../access/seniorPastorRole';
import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { ServantTypeRepository } from '../repositories/ServantTypeRepository';
import { AccessUserRepository } from '../repositories/AccessUserRepository';
import { grantLeaderRoleOnLink, defaultLeaderRoleOnLinkDeps } from '../services/LeaderRoleOnLink';
import { LEADER_ROLE, ServantActor } from '../services/ServantLeadership';
import { SettingsService } from '../services/SettingsService';
import { ConflictError, ValidationError } from '../utils/errors';

export const NO_LEADING_TYPE_MESSAGE =
  'Șablonul ales nu are o poziție care conduce biserica. Alegeți alt șablon sau adăugați poziția la Setări, Tipuri de slujitori.';
export const LEADER_EXISTS_MESSAGE = 'Conducătorul bisericii a fost deja adăugat.';
export const LEADER_MUST_BE_MALE_MESSAGE = 'Poziția aleasă este rezervată bărbaților.';
export const ACCOUNT_HAS_MEMBER_MESSAGE = 'Contul tău este deja legat de un membru.';

export interface LeaderInput {
  firstName: string;
  lastName: string;
  gender: 'M' | 'F';
  birthDate: string;
  /** The administrator is the leader: their account is linked to the new member and gets the Pastor role */
  isAdmin: boolean;
}

/**
 * The leader step of the wizard: the first member of the church, with the leading position, and, when the
 * administrator is that person, the Pastor role on their account. Position, role and the main pastor pick
 * go together in one transaction, through the same guards the servants page uses.
 */
export class SetupLeaderService {
  constructor(
    private readonly types = new ServantTypeRepository(),
    private readonly accounts = new ServantAccountRepository(),
    private readonly users = new AccessUserRepository(),
    private readonly settings = new SettingsService()
  ) {}

  async createLeader(input: LeaderInput, actor: ServantActor): Promise<{ memberId: number }> {
    const changedUsers: number[] = [];
    const memberId = await withAuditActor({ userId: actor.id, source: 'church_servants' }, async client => {
      await client.query('SELECT 1 FROM setup_state WHERE id = 1 FOR UPDATE'); // two calls cannot both pass the checks
      const [leading] = (await this.types.list(client)).filter(t => t.leads_church);
      if (!leading) throw new ValidationError(NO_LEADING_TYPE_MESSAGE);
      if (leading.requires_male && input.gender !== 'M') throw new ValidationError(LEADER_MUST_BE_MALE_MESSAGE);

      const leaderMember = await client.query(
        `SELECT 1 FROM members m JOIN servant_types t ON t.name = m.church_position
         WHERE t.leads_church AND m.deleted = false LIMIT 1`
      );
      if ((leaderMember.rowCount ?? 0) > 0 || await this.accounts.roleHolderExists(LEADER_ROLE, client)) {
        throw new ConflictError(LEADER_EXISTS_MESSAGE);
      }
      if (input.isAdmin && (await this.accounts.memberOfUser(actor.id, client)) !== null) {
        throw new ValidationError(ACCOUNT_HAS_MEMBER_MESSAGE);
      }

      const created = await client.query(
        `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, church_position, created_by)
         VALUES ($1, $2, $3, $4, $5, true, $6, $7) RETURNING id`,
        [input.firstName, input.lastName, `${input.lastName} ${input.firstName}`, input.birthDate, input.gender, leading.name, actor.id]
      );
      const id: number = created.rows[0].id;

      if (input.isAdmin) {
        await this.users.linkMember(client, actor.id, id);
        // The existing grant: it checks the actor may give it to themselves and records who gave it to whom
        if (!(await grantLeaderRoleOnLink(client, actor, actor.id, id, defaultLeaderRoleOnLinkDeps()))) {
          throw new ConflictError(LEADER_EXISTS_MESSAGE); // rolls everything back: no half-made leader
        }
        changedUsers.push(actor.id);
      }
      if (leading.signs_documents) {
        await client.query(
          `INSERT INTO church_settings (setting_key, setting_value, updated_by) VALUES ('senior_pastor_member_id', $1, $2)
           ON CONFLICT (setting_key) DO UPDATE SET setting_value = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP`,
          [String(id), actor.id]
        );
        changedUsers.push(...await syncSeniorPastorRole(client, actor.id));
      }
      return id;
    });
    // After the commit, so nobody caches the old values in between
    this.settings.invalidateCache();
    changedUsers.forEach(invalidateAccess);
    return { memberId };
  }
}
