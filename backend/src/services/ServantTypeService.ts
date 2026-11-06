import { syncSeniorPastorRole } from '../access/seniorPastorRole';
import { withAuditActor } from '../audit/actor';
import { ServantTypeRepository, ServantTypeRow, ServantTypeValues } from '../repositories/ServantTypeRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { ServantAccountRepository } from '../repositories/ServantAccountRepository';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessUserRepository } from '../repositories/AccessUserRepository';
import { invalidateAccess } from '../access/accessCache';
import { DocumentSignatoriesService } from './DocumentSignatoriesService';
import { LEADER_ROLE, ServantActor, assertMayManageLeaders, mayManageLeaders } from './ServantLeadership';
import { loadLeaderWords } from './leaderWords';
import { withMain } from '../utils/leaderWords';

export interface ServantTypeDto {
  id: number;
  name: string;
  sortOrder: number;
  leadsChurch: boolean;
  signsDocuments: boolean;
  requiresMale: boolean;
  memberCount: number;
}

export interface ServantTypeInput {
  name: string;
  sortOrder?: number;
  leadsChurch: boolean;
  signsDocuments: boolean;
  requiresMale: boolean;
}

const MAX_NAME = 255;
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const DUPLICATE_NAME = 'Există deja un tip de slujitor cu acest nume';

export function toServantTypeDto(row: ServantTypeRow): ServantTypeDto {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    leadsChurch: row.leads_church,
    signsDocuments: row.signs_documents,
    requiresMale: row.requires_male,
    memberCount: row.member_count,
  };
}

const inUseMessage = (name: string, count: number) =>
  `Tipul «${name}» este folosit de ${count} ${count === 1 ? 'slujitor' : 'slujitori'}. Mutați-i mai întâi la alt tip sau eliminați-i din listă`;

/**
 * The church's servant types and what each one allows. Everything else reads the capabilities
 * (leads_church, signs_documents, requires_male), so a type can be renamed freely.
 */
export class ServantTypeService {
  constructor(
    private repository = new ServantTypeRepository(),
    private signatories = new DocumentSignatoriesService(),
    private accounts = new ServantAccountRepository(),
    private users = new AccessUserRepository(),
    private roles: Pick<AccessRoleRepository, 'findByKey'> = new AccessRoleRepository(),
    private audit = new AccessAuditRepository()
  ) {}

  /** Whether the actor may give or take a leading position and change which types lead (the pages disable those otherwise) */
  async canManageLeaders(actor: ServantActor): Promise<boolean> {
    return mayManageLeaders(actor, this.accounts);
  }

  async list(): Promise<ServantTypeDto[]> {
    return (await this.repository.list()).map(toServantTypeDto);
  }

  /**
   * The type a member is about to be given, by the name members store. A type that requires a man
   * refuses a woman. Returns the type so the caller can read its capabilities.
   */
  async assertMemberCanHold(typeName: string, gender: string | null): Promise<ServantTypeRow> {
    const type = await this.repository.findByName(typeName.trim());
    if (!type) throw new ValidationError('Tipul de slujitor nu există');
    if (type.requires_male && gender !== 'M') {
      throw new ValidationError('Doar membrii de gen masculin pot fi desemnați ca slujitori');
    }
    return type;
  }

  async create(input: ServantTypeInput, actor: ServantActor): Promise<ServantTypeDto> {
    const name = validName(input.name);
    if (input.leadsChurch) await assertMayManageLeaders(actor, this.accounts);
    await this.assertNameFree(name, null);
    const values = toValues(input, name, input.sortOrder ?? await this.repository.nextSortOrder());
    try {
      return toServantTypeDto(await withAuditActor({ userId: actor.id, source: 'church_servants' }, client =>
        this.repository.create(values, client)));
    } catch (error) {
      throw translate(error, name);
    }
  }

  /**
   * Changing leads_church changes no existing account. It counts for accounts made from the member page after that
   * (the role comes at the first password change) and for invitations when ticked; online activation gives no role.
   */
  async update(id: number, input: ServantTypeInput, actor: ServantActor): Promise<ServantTypeDto> {
    const current = await this.repository.findById(id);
    if (!current) throw new NotFoundError('Tipul de slujitor nu a fost găsit');
    const name = validName(input.name);
    if (input.leadsChurch !== current.leads_church) await assertMayManageLeaders(actor, this.accounts);
    await this.assertNameFree(name, id);
    await this.assertSeniorKeepsCapabilities(current, input);
    const values = toValues(input, name, input.sortOrder ?? current.sort_order);
    try {
      // The new name goes to the members through the foreign key; their history shows who did it
      const updated = await withAuditActor({ userId: actor.id, source: 'church_servants' }, client =>
        this.repository.update(id, values, client));
      return toServantTypeDto(updated!);
    } catch (error) {
      throw translate(error, name);
    }
  }

  /**
   * Refused while active registered members hold it (the ones the servants list shows). A type held only by
   * deleted or unregistered members is deletable: their position is cleared with it, in one transaction.
   */
  async delete(id: number, actor: ServantActor): Promise<void> {
    const type = await this.repository.findById(id);
    if (!type) throw new NotFoundError('Tipul de slujitor nu a fost găsit');
    if (type.member_count > 0) throw new ValidationError(inUseMessage(type.name, type.member_count));
    if (type.leads_church) await assertMayManageLeaders(actor, this.accounts);
    const holders = type.leads_church ? await this.accounts.accountsHoldingPosition(type.name) : [];
    const role = holders.length > 0 ? await this.roles.findByKey(LEADER_ROLE) : null;
    let changed: number[] = [];
    try {
      await withAuditActor({ userId: actor.id, source: 'church_servants' }, async client => {
        await this.repository.clearPosition(type.name, client);
        // Their leading position goes, and the Pastor role with it
        for (const accountId of role ? holders : []) {
          await this.accounts.clearLeaderRolePending(accountId, client);
          if (!(await this.users.revokeRole(client, accountId, role!.id))) continue;
          await this.audit.insert(client, {
            actorUserId: actor.id, action: 'role_revoked', targetUserId: accountId, targetRoleId: role!.id,
            details: { roleName: role!.displayName, reason: 'church_position', position: type.name },
          });
        }
        await this.repository.delete(id, client);
        if (role) changed = await syncSeniorPastorRole(client, actor.id);
      });
    } catch (error) {
      throw translate(error, type.name, type.member_count);
    }
    holders.forEach(invalidateAccess);
    changed.forEach(invalidateAccess);
  }

  private async assertNameFree(name: string, exceptId: number | null): Promise<void> {
    const same = await this.repository.findByNameIgnoringCase(name);
    if (same && same.id !== exceptId) throw new ValidationError(DUPLICATE_NAME);
  }

  /** The main pastor must stay able to lead and to sign: their type cannot lose either capability (a rename is fine) */
  private async assertSeniorKeepsCapabilities(current: ServantTypeRow, input: ServantTypeInput): Promise<void> {
    const losesLead = current.leads_church && !input.leadsChurch;
    const losesSign = current.signs_documents && !input.signsDocuments;
    if (!losesLead && !losesSign) return;
    const senior = (await this.signatories.getSignatories()).seniorPastor;
    if (!senior) return;
    const seniorType = await this.repository.findByMemberId(senior.id);
    if (seniorType?.id === current.id) {
      const words = await loadLeaderWords();
      throw new ValidationError(
        `Tipul «${current.name}» este al ${withMain(words.ofThe)} și trebuie să rămână cu «Conduce biserica» și «Semnează documente». Alegeți întâi alt ${withMain(words.lower)} la Semnatari documente`
      );
    }
  }
}

function validName(raw: unknown): string {
  const name = String(raw ?? '').trim();
  if (!name) throw new ValidationError('Numele tipului este obligatoriu');
  if (name.length > MAX_NAME) throw new ValidationError(`Numele tipului are cel mult ${MAX_NAME} de caractere`);
  return name;
}

function toValues(input: ServantTypeInput, name: string, sortOrder: number): ServantTypeValues {
  return {
    name,
    sortOrder,
    leadsChurch: input.leadsChurch === true,
    signsDocuments: input.signsDocuments === true,
    requiresMale: input.requiresMale === true,
  };
}

/** A race the early checks could not see: the database still has the last word */
function translate(error: unknown, name: string, memberCount = 0): unknown {
  const code = (error as { code?: string }).code;
  if (code === UNIQUE_VIOLATION) return new ValidationError(DUPLICATE_NAME);
  if (code === FOREIGN_KEY_VIOLATION) return new ValidationError(inUseMessage(name, Math.max(memberCount, 1)));
  return error;
}
