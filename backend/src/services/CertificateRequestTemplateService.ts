import { pool } from '../config/database';
import { NotFoundError, ValidationError } from '../utils/errors';
import { SettingsService } from './SettingsService';
import {
  CERTIFICATE_TYPES, CertificateField, CertificateType, Gender, REQUEST_FIELDS,
  asGender, certificateValues, isBlankHtml, isCertificateType, renderTemplate, sampleSubject, sanitizeTemplateHtml,
} from './certificateText';
import { displayChurchName } from '../utils/churchName';

/**
 * The text of the request a member signs to ask for a certificate, one for men and one for women
 * (it speaks for the applicant). Stored in certificate_request_templates, edited in Settings next to the
 * certificate's template. The page around it (date and signature lines, extra notes) is the PDF layout's.
 */
export interface RequestTemplate {
  type: CertificateType;
  bodyMale: string;
  bodyFemale: string;
}

export interface RequestTemplateView extends RequestTemplate {
  fields: CertificateField[];
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

const MAX_BODY = 50000;

export class CertificateRequestTemplateService {
  private settingsService = new SettingsService();

  async list(): Promise<RequestTemplateView[]> {
    const result = await pool.query(
      `SELECT t.*, m.full_name AS updated_by_name
       FROM certificate_request_templates t
       LEFT JOIN users u ON u.id = t.updated_by
       LEFT JOIN members m ON m.id = u.member_id`
    );
    const rows = new Map(result.rows.map(row => [row.certificate_type as string, row]));
    return CERTIFICATE_TYPES.filter(type => rows.has(type)).map(type => {
      const row = rows.get(type);
      return {
        ...fromRow(row),
        fields: REQUEST_FIELDS[type],
        isDefault: row.body_male === row.default_body_male && row.body_female === row.default_body_female,
        updatedAt: row.updated_by ? new Date(row.updated_at).toISOString() : null,
        updatedByName: row.updated_by_name ?? null,
      };
    });
  }

  async get(type: CertificateType): Promise<RequestTemplate> {
    const result = await pool.query('SELECT * FROM certificate_request_templates WHERE certificate_type = $1', [type]);
    if (!result.rows[0]) {
      throw new NotFoundError(`Nu există un model de cerere pentru adeverința de tip ${type}`);
    }
    return fromRow(result.rows[0]);
  }

  async save(type: string, input: { bodyMale?: unknown; bodyFemale?: unknown }, userId: number): Promise<void> {
    const certificateType = checkType(type);
    const body = (value: unknown, label: string) => {
      if (typeof value !== 'string' || value.length > MAX_BODY || isBlankHtml(value)) {
        throw new ValidationError(`Textul cererii pentru ${label} nu poate fi gol`);
      }
      return sanitizeTemplateHtml(value);
    };
    const result = await pool.query(
      `UPDATE certificate_request_templates
       SET body_male = $2, body_female = $3, updated_by = $4, updated_at = NOW()
       WHERE certificate_type = $1`,
      [certificateType, body(input.bodyMale, 'frate'), body(input.bodyFemale, 'soră'), userId]
    );
    if (result.rowCount === 0) {
      throw new NotFoundError('Modelul cererii nu a fost găsit');
    }
  }

  /** Back to the text shipped with the app. */
  async reset(type: string, userId: number): Promise<void> {
    await pool.query(
      `UPDATE certificate_request_templates
       SET body_male = default_body_male, body_female = default_body_female, updated_by = $2, updated_at = NOW()
       WHERE certificate_type = $1`,
      [checkType(type), userId]
    );
  }

  /** An unsaved request text filled with sample data. */
  async preview(type: string, bodyHtml: unknown, gender: unknown): Promise<{ bodyHtml: string }> {
    checkType(type);
    if (typeof bodyHtml !== 'string' || bodyHtml.length > MAX_BODY) {
      throw new ValidationError('Textul cererii lipsește sau este prea lung');
    }
    const settings = await this.settingsService.getSettings();
    const values = certificateValues({
      ...sampleSubject(asGender(gender) ?? 'M'),
      churchName: displayChurchName(settings.church_name),
      churchAddress: settings.church_address,
      issuedOn: new Date(),
    });
    return { bodyHtml: renderTemplate(bodyHtml, values) };
  }
}

/** The request body for the applicant's gender; with none known, the men's text. */
export function requestBodyFor(template: RequestTemplate, gender: Gender | null): string {
  return gender === 'F' ? template.bodyFemale : template.bodyMale;
}

function fromRow(row: Record<string, any>): RequestTemplate {
  return { type: row.certificate_type, bodyMale: row.body_male, bodyFemale: row.body_female };
}

function checkType(type: string): CertificateType {
  if (!isCertificateType(type)) {
    throw new ValidationError('Tip de adeverință necunoscut');
  }
  return type;
}
