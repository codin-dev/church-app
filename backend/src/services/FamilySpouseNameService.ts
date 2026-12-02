import { FamilyRepository } from '../repositories/FamilyRepository';
import { FamilyRelationshipRepository } from '../repositories/FamilyRelationshipRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { withAuditActor } from '../audit/actor';

const logger = new Logger('FamilySpouseNameService');

export const SPOUSE_NAME_MAX_LENGTH = 255;

/** Trimmed name with single spaces, or null when nothing was written. */
export function cleanSpouseName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const cleaned = name.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (cleaned.length > SPOUSE_NAME_MAX_LENGTH) {
    throw new ValidationError(`Numele soțului/soției poate avea cel mult ${SPOUSE_NAME_MAX_LENGTH} de caractere`);
  }
  return cleaned;
}

/** The head of household's spouse who is not a church member: only a name is kept. */
export class FamilySpouseNameService {
  private familyRepository = new FamilyRepository();
  private familyRelationshipRepository = new FamilyRelationshipRepository();

  async setNonMemberSpouseName(familyId: number, name: unknown, actorId: number): Promise<void> {
    const family = await this.familyRepository.findById(familyId);
    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }
    const headId = family.head_of_household_id;
    if (!headId) {
      throw new ValidationError('Familia nu are cap de familie');
    }
    const cleaned = cleanSpouseName(name);
    if (cleaned && await this.familyRelationshipRepository.hasMemberSpouse(familyId, headId)) {
      throw new ValidationError('Soțul/soția capului de familie este deja membru în familie');
    }

    await withAuditActor({ userId: actorId }, async client => {
      await this.familyRelationshipRepository.setNonMemberSpouseName(familyId, headId, cleaned, client);

      const isValid = await this.familyRelationshipRepository.validateFamilyNotEmpty(familyId, client);
      if (!isValid) {
        throw new ValidationError(
          'Numele nu poate fi șters. Familia trebuie să conțină cel puțin un soț/soție sau un copil.'
        );
      }
    });

    logger.info('Non-member spouse name updated', { familyId, cleared: !cleaned });
  }
}
