import { pool } from '../config/database';
import { NotFoundError, ValidationError } from '../utils/errors';
import { SettingsService } from './SettingsService';
import { DocumentSignatoriesService, NO_SIGNATORY_NAMES } from './DocumentSignatoriesService';
import {
  Audience, CERTIFICATE_AUDIENCE, CERTIFICATE_FIELDS, CERTIFICATE_TYPES, CertificateField, CertificateType, Gender,
  asGender, certificateValues, sampleSubject, isBlankHtml, isCertificateType, renderTemplate, sanitizeTemplateHtml,
} from './certificateText';
import { displayChurchName } from '../utils/churchName';

/** What a certificate type is printed with; both bodies are template HTML (see certificateText.ts). */
export interface CertificateTemplate {
  type: CertificateType;
  title: string;
  bodyMale: string;
  bodyFemale: string;
  signPastor: boolean;
  signSecretary: boolean;
  /** A place for the church's stamp (L.S.) between the signatures */
  showStamp: boolean;
}

/** A template as Settings edits it: with its fields, its audience and whether it differs from the shipped text. */
export interface CertificateTemplateView extends CertificateTemplate {
  audience: Audience;
  fields: CertificateField[];
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface TemplatePreview {
  bodyHtml: string;
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
}

export interface CertificateTemplateInput {
  title?: unknown;
  bodyMale?: unknown;
  bodyFemale?: unknown;
  signPastor?: unknown;
  signSecretary?: unknown;
  showStamp?: unknown;
}

const MAX_TITLE = 200;
const MAX_BODY = 50000;

/** Certificate templates stored in certificate_templates, edited by the secretariat in Settings. */
export class CertificateTemplateService {
  private settingsService = new SettingsService();
  private signatoriesService = new DocumentSignatoriesService();

  async list(): Promise<CertificateTemplateView[]> {
    const result = await pool.query(
      `SELECT t.*, m.full_name AS updated_by_name
       FROM certificate_templates t
       LEFT JOIN users u ON u.id = t.updated_by
       LEFT JOIN members m ON m.id = u.member_id`
    );
    const rows = new Map(result.rows.map(row => [row.certificate_type as string, row]));
    return CERTIFICATE_TYPES.filter(type => rows.has(type)).map(type => {
      const row = rows.get(type);
      return {
        ...fromRow(row),
        audience: CERTIFICATE_AUDIENCE[type],
        fields: CERTIFICATE_FIELDS[type],
        isDefault: row.title === row.default_title
          && row.body_male === row.default_body_male
          && row.body_female === row.default_body_female
          && row.sign_pastor === row.default_sign_pastor
          && row.sign_secretary === row.default_sign_secretary
          && row.show_stamp === row.default_show_stamp,
        updatedAt: row.updated_by ? new Date(row.updated_at).toISOString() : null,
        updatedByName: row.updated_by_name ?? null,
      };
    });
  }

  /** The template a certificate of this type is printed with. */
  async get(type: CertificateType): Promise<CertificateTemplate> {
    const result = await pool.query('SELECT * FROM certificate_templates WHERE certificate_type = $1', [type]);
    if (!result.rows[0]) {
      throw new NotFoundError(`Nu există un model pentru adeverința de tip ${type}`);
    }
    return fromRow(result.rows[0]);
  }

  async save(type: string, input: CertificateTemplateInput, userId: number): Promise<void> {
    const template = validate(checkType(type), input);
    const result = await pool.query(
      `UPDATE certificate_templates
       SET title = $2, body_male = $3, body_female = $4, sign_pastor = $5, sign_secretary = $6,
           show_stamp = $8, updated_by = $7, updated_at = NOW()
       WHERE certificate_type = $1`,
      [template.type, template.title, template.bodyMale, template.bodyFemale, template.signPastor, template.signSecretary, userId,
        template.showStamp]
    );
    if (result.rowCount === 0) {
      throw new NotFoundError('Modelul nu a fost găsit');
    }
  }

  /** Back to the text shipped with the app. */
  async reset(type: string, userId: number): Promise<void> {
    await pool.query(
      `UPDATE certificate_templates
       SET title = default_title, body_male = default_body_male, body_female = default_body_female,
           sign_pastor = default_sign_pastor, sign_secretary = default_sign_secretary, show_stamp = default_show_stamp,
           updated_by = $2, updated_at = NOW()
       WHERE certificate_type = $1`,
      [checkType(type), userId]
    );
  }

  /** An unsaved template body filled with sample data, with the church's real header and signatories. */
  async preview(type: string, bodyHtml: unknown, gender: unknown): Promise<TemplatePreview> {
    checkType(type);
    if (typeof bodyHtml !== 'string' || bodyHtml.length > MAX_BODY) {
      throw new ValidationError('Textul modelului lipsește sau este prea lung');
    }
    const [settings, signatories] = await Promise.all([
      this.settingsService.getSettings(),
      this.signatoriesService.getSignatoryNames().catch(() => NO_SIGNATORY_NAMES),
    ]);
    const values = certificateValues({
      ...sampleSubject(asGender(gender) ?? 'M'),
      churchName: displayChurchName(settings.church_name),
      churchAddress: settings.church_address,
      issuedOn: new Date(),
    });
    return {
      bodyHtml: renderTemplate(bodyHtml, values),
      churchName: displayChurchName(settings.church_name),
      churchAddress: settings.church_address || '',
      ...signatories,
    };
  }
}

/** The body for a gender; with no gender known, the men's text is the starting point. */
export function bodyFor(template: CertificateTemplate, gender: Gender | null): string {
  return gender === 'F' ? template.bodyFemale : template.bodyMale;
}

function fromRow(row: Record<string, any>): CertificateTemplate {
  return {
    type: row.certificate_type,
    title: row.title,
    bodyMale: row.body_male,
    bodyFemale: row.body_female,
    signPastor: row.sign_pastor,
    signSecretary: row.sign_secretary,
    showStamp: row.show_stamp !== false,
  };
}

function checkType(type: string): CertificateType {
  if (!isCertificateType(type)) {
    throw new ValidationError('Tip de adeverință necunoscut');
  }
  return type;
}

function validate(type: CertificateType, input: CertificateTemplateInput): CertificateTemplate {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > MAX_TITLE) {
    throw new ValidationError(`Titlul este obligatoriu și poate avea cel mult ${MAX_TITLE} de caractere`);
  }
  const body = (value: unknown, label: string) => {
    if (typeof value !== 'string' || value.length > MAX_BODY || isBlankHtml(value)) {
      throw new ValidationError(`Textul pentru ${label} nu poate fi gol`);
    }
    return sanitizeTemplateHtml(value);
  };
  const audience = CERTIFICATE_AUDIENCE[type];
  const signPastor = input.signPastor === true;
  const signSecretary = input.signSecretary === true;
  if (!signPastor && !signSecretary) {
    throw new ValidationError('Alege cel puțin o semnătură');
  }
  return {
    type,
    title,
    bodyMale: body(input.bodyMale, audience === 'child' ? 'băiat' : 'frate'),
    bodyFemale: body(input.bodyFemale, audience === 'child' ? 'fată' : 'soră'),
    signPastor,
    signSecretary,
    // Older clients that don't send it keep the stamp place
    showStamp: input.showStamp !== false,
  };
}
