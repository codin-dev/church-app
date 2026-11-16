import { pool } from '../config/database';
import { publicUrlConfig } from '../config/publicUrl';
import { NotFoundError, ValidationError } from '../utils/errors';
import { displayChurchName } from '../utils/churchName';
import { CertificateField, isBlankHtml, sanitizeTemplateHtml } from './certificateText';
import { SettingsService } from './SettingsService';
import {
  MAX_EMAIL_BODY, MAX_SHORT, MAX_SUBJECT, SAMPLE_VALUES, TEMPLATE_KEYS, TemplateKey, UPDATE_REQUEST_FIELDS,
  UpdateRequestValues, isEmailKey, isTemplateKey, renderEmail, renderShort,
} from './updateRequestText';

/**
 * The four texts of a data update request, edited in Settings → Modele cerere actualizare date.
 * Stored in member_update_request_templates (migration 088), each with the text shipped with the app.
 */
export interface TemplateView {
  key: TemplateKey;
  subject: string | null;
  body: string;
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

/** This installation's site and activation page, as the messages link them */
export function siteLinks(): Pick<UpdateRequestValues, 'link_site' | 'link_activare'> {
  const site = publicUrlConfig().frontendUrl.replace(/\/+$/, '');
  return { link_site: site, link_activare: `${site}/claim-account` };
}

export class MemberUpdateRequestTemplateService {
  private settingsService = new SettingsService();

  async list(): Promise<{ templates: TemplateView[]; fields: CertificateField[] }> {
    const result = await pool.query(
      `SELECT t.*, m.full_name AS updated_by_name
       FROM member_update_request_templates t
       LEFT JOIN users u ON u.id = t.updated_by
       LEFT JOIN members m ON m.id = u.member_id`
    );
    const rows = new Map(result.rows.map(row => [row.key as string, row]));
    const templates = TEMPLATE_KEYS.filter(key => rows.has(key)).map(key => {
      const row = rows.get(key);
      return {
        key,
        subject: row.subject,
        body: row.body,
        isDefault: row.body === row.default_body && row.subject === row.default_subject,
        updatedAt: row.updated_by ? new Date(row.updated_at).toISOString() : null,
        updatedByName: row.updated_by_name ?? null,
      };
    });
    return { templates, fields: UPDATE_REQUEST_FIELDS };
  }

  async get(key: TemplateKey): Promise<{ subject: string | null; body: string }> {
    const result = await pool.query('SELECT subject, body FROM member_update_request_templates WHERE key = $1', [key]);
    if (!result.rows[0]) throw new NotFoundError('Modelul mesajului nu a fost găsit');
    return { subject: result.rows[0].subject, body: result.rows[0].body };
  }

  async save(key: string, input: { subject?: unknown; body?: unknown }, userId: number): Promise<void> {
    const templateKey = checkKey(key);
    const { subject, body } = clean(templateKey, input);
    const result = await pool.query(
      `UPDATE member_update_request_templates SET subject = $2, body = $3, updated_by = $4, updated_at = NOW() WHERE key = $1`,
      [templateKey, subject, body, userId]
    );
    if (result.rowCount === 0) throw new NotFoundError('Modelul mesajului nu a fost găsit');
  }

  /** Back to the text shipped with the app. */
  async reset(key: string, userId: number): Promise<void> {
    await pool.query(
      `UPDATE member_update_request_templates
       SET subject = default_subject, body = default_body, updated_by = $2, updated_at = NOW()
       WHERE key = $1`,
      [checkKey(key), userId]
    );
  }

  /** An unsaved text filled with sample data, this installation's links and the church's name. */
  async preview(key: string, input: { subject?: unknown; body?: unknown }): Promise<{ subject: string | null; body: string }> {
    const templateKey = checkKey(key);
    const { subject, body } = clean(templateKey, input);
    const settings = await this.settingsService.getSettings();
    const values: UpdateRequestValues = {
      ...SAMPLE_VALUES, ...siteLinks(), biserica: displayChurchName(settings.church_name),
    };
    if (!isEmailKey(templateKey)) return { subject: null, body: renderShort(body, values) };
    const email = renderEmail(subject ?? '', body, values);
    return { subject: email.subject, body: email.html };
  }
}

function checkKey(key: string): TemplateKey {
  if (!isTemplateKey(key)) throw new ValidationError('Model de mesaj necunoscut');
  return key;
}

/** The text as it may be stored: short texts trimmed and bounded, emails with a subject and sanitized HTML. */
function clean(key: TemplateKey, input: { subject?: unknown; body?: unknown }): { subject: string | null; body: string } {
  if (!isEmailKey(key)) {
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    if (body.length < 1 || body.length > MAX_SHORT) {
      throw new ValidationError(`Textul mesajului trebuie să aibă între 1 și ${MAX_SHORT} de caractere`);
    }
    return { subject: null, body };
  }
  const subject = typeof input.subject === 'string' ? input.subject.replace(/\s+/g, ' ').trim() : '';
  if (subject.length < 1 || subject.length > MAX_SUBJECT) {
    throw new ValidationError(`Subiectul emailului trebuie să aibă între 1 și ${MAX_SUBJECT} de caractere`);
  }
  if (typeof input.body !== 'string' || input.body.length > MAX_EMAIL_BODY || isBlankHtml(input.body)) {
    throw new ValidationError('Textul emailului nu poate fi gol');
  }
  return { subject, body: sanitizeTemplateHtml(input.body) };
}
