import { LetterTypeRepository, LetterTypeRow, LetterTypeValues } from '../repositories/LetterTypeRepository';
import { ConfidentialLogRepository } from '../repositories/ConfidentialLogRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { SettingsService } from './SettingsService';
import { DocumentSignatoriesService, NO_SIGNATORY_NAMES } from './DocumentSignatoriesService';
import { TemplatePreview } from './CertificateTemplateService';
import { isBlankHtml, renderTemplate, sanitizeTemplateHtml } from './certificateText';
import { LETTER_VARIANTS, LetterVariant, letterValues } from './letterText';
import { ConfidentialAccess, canWriteLetter } from './letterAccess';
import { ForbiddenError } from '../utils/errors';
import { displayChurchName } from '../utils/churchName';
import { loadLeaderWords } from './leaderWords';

/** A letter type as Settings edits it (Setări → Modele scrisori). */
export interface LetterTypeDto {
  id: number;
  name: string;
  title: string;
  bodyMale: string;
  bodyFemale: string;
  bodyNeutral: string | null;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  isActive: boolean;
  /** Seen and used only by pastors and, read-only, by the users they allow (letterAccess.ts) */
  isConfidential: boolean;
  /** Letters made from this type, drafts included; a type with letters can only be deactivated */
  letterCount: number;
}

export type LetterTypeInput = Omit<LetterTypeDto, 'id' | 'letterCount'>;

const MAX_NAME = 150;
const MAX_TITLE = 200;
const MAX_BODY = 50000;
const UNIQUE_VIOLATION = '23505';

/** Sample recipient a template preview is filled with; the name follows the variant. */
const SAMPLE_NAMES: Record<LetterVariant, string> = {
  M: 'Popescu Andrei',
  F: 'Popescu Ana',
  N: 'Biserica Exemplu Localitatea Exemplu',
};

export function toLetterTypeDto(row: LetterTypeRow): LetterTypeDto {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    bodyMale: row.body_male,
    bodyFemale: row.body_female,
    bodyNeutral: row.body_neutral,
    signPastor: row.sign_pastor,
    signSecretary: row.sign_secretary,
    showStamp: row.show_stamp,
    isActive: row.is_active,
    isConfidential: row.is_confidential,
    letterCount: row.letter_count,
  };
}

/** Letter types: defined by the secretariat, each with a men's, women's and optional neutral text. */
export class LetterTypeService {
  private settingsService = new SettingsService();
  private signatoriesService = new DocumentSignatoriesService();

  constructor(private repository = new LetterTypeRepository(), private log = new ConfidentialLogRepository()) {}

  /** Confidential types are listed only to pastors, the only ones who write those letters */
  async list(activeOnly = false, access: ConfidentialAccess = 'none'): Promise<LetterTypeDto[]> {
    return (await this.repository.list(activeOnly, access === 'full')).map(toLetterTypeDto);
  }

  async get(id: number): Promise<LetterTypeRow> {
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundError('Tipul de scrisoare nu a fost găsit');
    return row;
  }

  async create(input: LetterTypeInput, userId: number, access: ConfidentialAccess = 'none'): Promise<LetterTypeDto> {
    const values = validate(input);
    await assertMayMarkConfidential(values.isConfidential, access);
    const row = await this.withUniqueName(() => this.repository.create(values, userId));
    if (row.is_confidential) await this.log.recordAccessChange(userId, 'type_marked', { letterTypeId: row.id });
    return toLetterTypeDto(row);
  }

  async update(id: number, input: LetterTypeInput, userId: number, access: ConfidentialAccess = 'none'): Promise<LetterTypeDto> {
    const before = await this.getVisible(id, access);
    const values = validate(input);
    await assertMayMarkConfidential(values.isConfidential, access);
    const row = await this.withUniqueName(() => this.repository.update(id, values, userId));
    if (!row) throw new NotFoundError('Tipul de scrisoare nu a fost găsit');
    if (before.is_confidential !== values.isConfidential) {
      await this.log.recordAccessChange(userId, values.isConfidential ? 'type_marked' : 'type_unmarked', { letterTypeId: id });
    }
    return toLetterTypeDto(row);
  }

  async delete(id: number, access: ConfidentialAccess = 'none'): Promise<void> {
    const row = await this.getVisible(id, access);
    if (row.letter_count > 0) {
      throw new ValidationError('Tipul are scrisori emise sau ciorne. Îl puteți dezactiva.');
    }
    await this.repository.delete(id);
  }

  /** A type this user may manage: a confidential one is "not found" for anyone but a pastor */
  private async getVisible(id: number, access: ConfidentialAccess): Promise<LetterTypeRow> {
    const row = await this.get(id);
    if (!canWriteLetter(row.is_confidential, access)) throw new NotFoundError('Tipul de scrisoare nu a fost găsit');
    return row;
  }

  /** An unsaved text filled with a sample recipient, with the church's real header and signatories. */
  async preview(bodyHtml: string, variant: LetterVariant): Promise<TemplatePreview> {
    const [settings, signatories] = await Promise.all([
      this.settingsService.getSettings(),
      this.signatoriesService.getSignatoryNames().catch(() => NO_SIGNATORY_NAMES),
    ]);
    const churchName = displayChurchName(settings.church_name);
    const isMember = variant !== 'N';
    const values = letterValues({
      recipientName: SAMPLE_NAMES[variant],
      recipientAddress: 'Str. Exemplu nr. 3\nLocalitatea Exemplu',
      birthDate: isMember ? '1985-04-12' : null,
      memberSince: isMember ? '2015-06-07' : null,
      baptismDate: isMember ? '2015-06-07' : null,
      churchName,
      churchAddress: settings.church_address || '',
      issuedOn: new Date(),
    });
    return {
      bodyHtml: renderTemplate(bodyHtml, values),
      churchName,
      churchAddress: settings.church_address || '',
      ...signatories,
    };
  }

  private async withUniqueName<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ValidationError('Există deja un tip de scrisoare cu acest nume');
      }
      throw error;
    }
  }
}

async function assertMayMarkConfidential(isConfidential: boolean, access: ConfidentialAccess): Promise<void> {
  if (isConfidential && access !== 'full') {
    throw new ForbiddenError(`Doar ${(await loadLeaderWords()).thePlural} pot face un tip de scrisoare confidențial`);
  }
}

export function isLetterVariant(value: unknown): value is LetterVariant {
  return LETTER_VARIANTS.includes(value as LetterVariant);
}

function validate(input: LetterTypeInput): LetterTypeValues {
  const name = input.name?.trim() ?? '';
  if (!name || name.length > MAX_NAME) {
    throw new ValidationError(`Numele este obligatoriu și poate avea cel mult ${MAX_NAME} de caractere`);
  }
  const title = input.title?.trim() ?? '';
  if (!title || title.length > MAX_TITLE) {
    throw new ValidationError(`Titlul este obligatoriu și poate avea cel mult ${MAX_TITLE} de caractere`);
  }
  if (!input.signPastor && !input.signSecretary) {
    throw new ValidationError('Alegeți cel puțin o semnătură');
  }
  const body = (value: string, label: string) => {
    const clean = sanitizeTemplateHtml(value ?? '');
    if (clean.length > MAX_BODY || isBlankHtml(clean)) {
      throw new ValidationError(`Textul pentru ${label} nu poate fi gol`);
    }
    return clean;
  };
  const neutral = input.bodyNeutral ? sanitizeTemplateHtml(input.bodyNeutral) : '';
  if (neutral.length > MAX_BODY) throw new ValidationError('Textul neutru este prea lung');
  return {
    name,
    title,
    bodyMale: body(input.bodyMale, 'frate'),
    bodyFemale: body(input.bodyFemale, 'soră'),
    bodyNeutral: neutral && !isBlankHtml(neutral) ? neutral : null,
    signPastor: input.signPastor,
    signSecretary: input.signSecretary,
    showStamp: input.showStamp,
    isActive: input.isActive,
    isConfidential: input.isConfidential === true,
  };
}
