import { pool } from '../config/database';
import { invalidateAccess } from '../access/accessCache';
import { syncSeniorPastorRole } from '../access/seniorPastorRole';
import { inTransaction } from '../access/transaction';
import { ForbiddenError, ValidationError } from '../utils/errors';
import { ServantTypeRepository } from '../repositories/ServantTypeRepository';
import { SettingsService } from './SettingsService';
import { DEFAULT_LEADER_TITLE, resolveLeaderTerms, upperFirst, withMain } from '../utils/leaderWords';
import { loadLeaderWords } from './leaderWords';

export interface Signatory {
  id: number;
  full_name: string;
}

export interface DocumentSignatories {
  seniorPastor: Signatory | null;
  secretary: Signatory | null;
}

/** The names printed under documents, and what the church calls the first signatory («Pastor,») */
export interface SignatoryNames {
  pastorName: string;
  secretaryName: string;
  leaderTitle: string;
}

/** Names when the signatories cannot be read: documents still print, with the default title */
export const NO_SIGNATORY_NAMES: SignatoryNames = { pastorName: '', secretaryName: '', leaderTitle: DEFAULT_LEADER_TITLE };

/**
 * The main pastor and the secretary whose names go under the church's printed documents.
 * Kept as member ids in church_settings, so a renamed member shows up with the new name.
 * The main pastor also holds the Senior pastor access role, which follows this pick.
 */
export class DocumentSignatoriesService {
  private settingsService = new SettingsService();
  private servantTypes = new ServantTypeRepository();

  async getSignatories(): Promise<DocumentSignatories> {
    const settings = await this.settingsService.getSettings();
    const [seniorPastor, secretary] = await Promise.all([
      this.findMember(settings.senior_pastor_member_id),
      this.findMember(settings.secretary_member_id),
    ]);
    return { seniorPastor, secretary };
  }

  /** Names as printed on documents: "Last First", or empty when nobody is set. */
  async getSignatoryNames(): Promise<SignatoryNames> {
    const [{ seniorPastor, secretary }, settings] = await Promise.all([this.getSignatories(), this.settingsService.getSettings()]);
    return {
      pastorName: seniorPastor?.full_name ?? '',
      secretaryName: secretary?.full_name ?? '',
      leaderTitle: resolveLeaderTerms(settings.term_leader, settings.term_leader_plural).title,
    };
  }

  async updateSignatories(
    seniorPastorId: number | null,
    secretaryId: number | null,
    actor: { id: number; isAdmin: boolean }
  ): Promise<DocumentSignatories> {
    const current = await this.getSignatories();
    if ((current.seniorPastor?.id ?? null) !== seniorPastorId && !actor.isAdmin) {
      throw new ForbiddenError(`Doar administratorul poate schimba ${withMain((await loadLeaderWords()).the)}`);
    }
    // An already saved senior stays valid until someone picks another one
    if (seniorPastorId !== null && seniorPastorId !== current.seniorPastor?.id) {
      if (!(await this.servantTypes.memberCanBeSenior(seniorPastorId))) {
        const names = await this.servantTypes.seniorTypeNames();
        throw new ValidationError(names.length > 0
          ? `${upperFirst(withMain((await loadLeaderWords()).the))} trebuie ales dintre slujitorii cu poziția ${names.join(' sau ')}`
          : 'Niciun tip de slujitor nu conduce biserica și semnează documente. Bifați «Conduce biserica» și «Semnează documente» la Setări, Tipuri de slujitori');
      }
    }
    if (secretaryId !== null) {
      const result = await pool.query(
        `SELECT 1 FROM members WHERE id = $1 AND deleted = false AND is_registered_member = true`,
        [secretaryId]
      );
      if (result.rowCount === 0) {
        throw new ValidationError('Secretarul trebuie să fie un membru înregistrat');
      }
    }

    await this.settingsService.writeSettings({
      senior_pastor_member_id: seniorPastorId === null ? '' : String(seniorPastorId),
      secretary_member_id: secretaryId === null ? '' : String(secretaryId),
    }, actor.id);

    const changedUsers = await inTransaction(client => syncSeniorPastorRole(client, actor.id));
    changedUsers.forEach(invalidateAccess);

    return this.getSignatories();
  }

  async isSeniorPastor(memberId: number): Promise<boolean> {
    const { seniorPastor } = await this.getSignatories();
    return seniorPastor?.id === memberId;
  }

  private async findMember(id: string | undefined): Promise<Signatory | null> {
    if (!id || !/^\d+$/.test(id)) return null;
    const result = await pool.query(
      `SELECT id, last_name || ' ' || first_name AS full_name
       FROM members WHERE id = $1 AND deleted = false`,
      [parseInt(id)]
    );
    return result.rows[0] ?? null;
  }
}
