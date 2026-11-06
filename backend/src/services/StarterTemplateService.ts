import { getStarterTemplate, STARTER_TEMPLATE_KEYS, type StarterTemplate, type StarterTemplateKey } from '../starterTemplates';
import { empty } from '../starterTemplates/empty';
import { evangelical } from '../starterTemplates/evangelical';
import { pentecostal } from '../starterTemplates/pentecostal';
import { ValidationError } from '../utils/errors';

/** Anything with `query`: a pg client in the caller's transaction */
export interface TemplateClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

/** Every version of the letter texts the product has shipped, so an untouched letter type can be told from an edited one */
const SHIPPED_LETTER_TEXTS = [pentecostal, evangelical, empty].flatMap(t => t.letterTypes);

/**
 * Gives a church the content of a starter template: servant types, the leader's title, the member
 * commitments, and the texts of certificates, requests and letters.
 *
 * It runs on the caller's client and opens no transaction of its own, so a failure halfway is rolled
 * back by whoever started the transaction. It only adds or replaces what the church has not touched:
 * a servant type that exists stays as it is (and none is ever deleted), a setting that is already set
 * stays, and a text the church edited stays. Applying the same template twice changes nothing.
 */
export class StarterTemplateService {
  async apply(key: StarterTemplateKey | string, client: TemplateClient): Promise<void> {
    const template = getStarterTemplate(key);
    if (!template) {
      throw new ValidationError(`Șablon necunoscut. Alegeți unul dintre: ${STARTER_TEMPLATE_KEYS.join(', ')}`);
    }
    await this.applyServantTypes(template, client);
    await this.applySettings(template, client);
    await this.applyCertificateTemplates(template, client);
    await this.applyRequestTemplates(template, client);
    await this.applyLetterTypes(template, client);
  }

  /** A type with the same name (any letter case) is left exactly as the church has it */
  private async applyServantTypes(template: StarterTemplate, client: TemplateClient): Promise<void> {
    for (const type of template.servantTypes) {
      await client.query(
        `INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male)
         SELECT $1::varchar, $2, $3, $4, $5
         WHERE NOT EXISTS (SELECT 1 FROM servant_types WHERE LOWER(name) = LOWER($1::varchar))`,
        [type.name, type.sortOrder, type.leadsChurch, type.signsDocuments, type.requiresMale],
      );
    }
  }

  /**
   * Terms and commitments are written only while the church has not set them. The two titles go as a pair:
   * if either is already set, neither is written, so a church never ends up with one word from each vocabulary.
   */
  private async applySettings(template: StarterTemplate, client: TemplateClient): Promise<void> {
    const entries: Array<[string, string]> = [];
    if (template.terms && !(await this.anyTermSet(client))) {
      entries.push(['term_leader', template.terms.leader], ['term_leader_plural', template.terms.leaderPlural]);
    }
    if (template.commitments.length > 0) entries.push(['membership_commitments', JSON.stringify(template.commitments)]);
    for (const [settingKey, value] of entries) {
      await client.query(
        `INSERT INTO church_settings (setting_key, setting_value, updated_at) VALUES ($1, $2, CURRENT_TIMESTAMP)
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP
         WHERE church_settings.setting_value IS NULL OR BTRIM(church_settings.setting_value) = ''`,
        [settingKey, value],
      );
    }
  }

  private async anyTermSet(client: TemplateClient): Promise<boolean> {
    const { rows } = await client.query(
      `SELECT 1 FROM church_settings
       WHERE setting_key IN ('term_leader', 'term_leader_plural') AND BTRIM(COALESCE(setting_value, '')) <> '' LIMIT 1`);
    return rows.length > 0;
  }

  /** A template still equal to its own default_* columns was never edited, so the new text replaces both */
  private async applyCertificateTemplates(template: StarterTemplate, client: TemplateClient): Promise<void> {
    for (const t of template.certificateTemplates) {
      await client.query(
        `INSERT INTO certificate_templates (certificate_type, title, body_male, body_female, sign_pastor, sign_secretary,
           default_title, default_body_male, default_body_female, default_sign_pastor, default_sign_secretary)
         VALUES ($1, $2, $3, $4, $5, $6, $2, $3, $4, $5, $6)
         ON CONFLICT (certificate_type) DO UPDATE SET
           title = EXCLUDED.title, body_male = EXCLUDED.body_male, body_female = EXCLUDED.body_female,
           sign_pastor = EXCLUDED.sign_pastor, sign_secretary = EXCLUDED.sign_secretary,
           default_title = EXCLUDED.title, default_body_male = EXCLUDED.body_male, default_body_female = EXCLUDED.body_female,
           default_sign_pastor = EXCLUDED.sign_pastor, default_sign_secretary = EXCLUDED.sign_secretary,
           updated_at = NOW()
         WHERE certificate_templates.title = certificate_templates.default_title
           AND certificate_templates.body_male = certificate_templates.default_body_male
           AND certificate_templates.body_female = certificate_templates.default_body_female
           AND certificate_templates.sign_pastor = certificate_templates.default_sign_pastor
           AND certificate_templates.sign_secretary = certificate_templates.default_sign_secretary
           AND (certificate_templates.title, certificate_templates.body_male, certificate_templates.body_female,
                certificate_templates.sign_pastor, certificate_templates.sign_secretary)
               IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.body_male, EXCLUDED.body_female, EXCLUDED.sign_pastor, EXCLUDED.sign_secretary)`,
        [t.certificateType, t.title, t.bodyMale, t.bodyFemale, t.signPastor, t.signSecretary],
      );
    }
  }

  private async applyRequestTemplates(template: StarterTemplate, client: TemplateClient): Promise<void> {
    for (const t of template.requestTemplates) {
      await client.query(
        `INSERT INTO certificate_request_templates (certificate_type, body_male, body_female, default_body_male, default_body_female)
         VALUES ($1, $2, $3, $2, $3)
         ON CONFLICT (certificate_type) DO UPDATE SET
           body_male = EXCLUDED.body_male, body_female = EXCLUDED.body_female,
           default_body_male = EXCLUDED.body_male, default_body_female = EXCLUDED.body_female, updated_at = NOW()
         WHERE certificate_request_templates.body_male = certificate_request_templates.default_body_male
           AND certificate_request_templates.body_female = certificate_request_templates.default_body_female
           AND (certificate_request_templates.body_male, certificate_request_templates.body_female)
               IS DISTINCT FROM (EXCLUDED.body_male, EXCLUDED.body_female)`,
        [t.certificateType, t.bodyMale, t.bodyFemale],
      );
    }
  }

  /**
   * Letter types have no default_* columns, so a type counts as untouched when its text is one the product
   * shipped (in any template). A type with another text, or another name, is the church's own.
   */
  private async applyLetterTypes(template: StarterTemplate, client: TemplateClient): Promise<void> {
    for (const t of template.letterTypes) {
      const { rows } = await client.query(
        `SELECT id, title, body_male, body_female, body_neutral, sign_pastor, sign_secretary, show_stamp
         FROM letter_types WHERE name = $1`, [t.name]);
      const row = rows[0];
      if (!row) {
        await client.query(
          `INSERT INTO letter_types (name, title, body_male, body_female, body_neutral, sign_pastor, sign_secretary, show_stamp)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [t.name, t.title, t.bodyMale, t.bodyFemale, t.bodyNeutral, t.signPastor, t.signSecretary, t.showStamp]);
        continue;
      }
      const untouched = SHIPPED_LETTER_TEXTS.some(shipped =>
        shipped.title === row.title && shipped.bodyMale === row.body_male && shipped.bodyFemale === row.body_female
        && shipped.bodyNeutral === row.body_neutral && shipped.signPastor === row.sign_pastor
        && shipped.signSecretary === row.sign_secretary && shipped.showStamp === row.show_stamp);
      if (!untouched) continue;
      await client.query(
        `UPDATE letter_types SET title = $2, body_male = $3, body_female = $4, body_neutral = $5,
           sign_pastor = $6, sign_secretary = $7, show_stamp = $8, updated_at = NOW()
         WHERE id = $1 AND (title, body_male, body_female) IS DISTINCT FROM ($2, $3, $4)`,
        [row.id, t.title, t.bodyMale, t.bodyFemale, t.bodyNeutral, t.signPastor, t.signSecretary, t.showStamp]);
    }
  }
}
