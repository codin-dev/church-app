import { readFileSync } from 'fs';
import { join } from 'path';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../test/throwawayPostgres';
import { getStarterTemplate } from '../starterTemplates';
import { pentecostal } from '../starterTemplates/pentecostal';
import { PRIVACY_POLICY_TEXT, TERMS_OF_SERVICE_TEXT } from '../starterTemplates/legalTexts';

const MIGRATION_080 = readFileSync(join(MIGRATIONS, '080_neutral_fresh_install.sql'), 'utf8');
const pg = new ThrowawayPostgres();

const freshDb = async (): Promise<Client> => (await pg.freshDb()).db;

/** The rows the migration may change */
async function documents(db: Client) {
  const q = async (sql: string) => (await db.query(sql)).rows;
  return {
    certificates: await q('SELECT * FROM certificate_templates ORDER BY certificate_type'),
    requests: await q('SELECT * FROM certificate_request_templates ORDER BY certificate_type'),
    letters: await q('SELECT * FROM letter_types ORDER BY id'),
    legal: await q('SELECT * FROM legal_documents ORDER BY id'),
    roles: await q('SELECT * FROM roles ORDER BY id'),
    committeeRoles: await q('SELECT key, label, sort_order FROM committee_roles ORDER BY sort_order'),
    ministryRoles: await q('SELECT * FROM ministry_roles ORDER BY id'),
  };
}

describe('migration 080 text', () => {
  it('carries the legal texts of the app, so a fresh install and a served default agree', () => {
    expect(MIGRATION_080).toContain(PRIVACY_POLICY_TEXT);
    expect(MIGRATION_080).toContain(TERMS_OF_SERVICE_TEXT);
  });

  it('leaves the documents alone when there are users', () => {
    // The only statement before the first RETURN is the commitments setting, added only when missing
    const guard = MIGRATION_080.slice(MIGRATION_080.indexOf('IF EXISTS (SELECT 1 FROM users)'), MIGRATION_080.indexOf('RETURN;'));
    expect(guard.match(/\b(UPDATE|DELETE|INSERT)\b/g)).toEqual(['INSERT']);
    expect(guard).toContain('ON CONFLICT (setting_key) DO NOTHING');
  });
});

describe.skipIf(!binDir)('migration 080_neutral_fresh_install', () => {
  beforeAll(() => pg.start('080'), 120000);
  afterAll(() => pg.stop());

  it('fresh install gets neutral documents', async () => {
    const db = await freshDb();
    expect(JSON.stringify(await documents(db))).toMatch(/Penticostal/); // before: the old wording is there
    await db.query(MIGRATION_080);
    const text = JSON.stringify(await documents(db)).toLowerCase();
    expect(text).not.toContain('penticostal');
    expect(text).not.toContain('biserica.ro');
    expect(text).not.toContain('cultul');
    expect(text).not.toContain('@');
  });

  it('gives a fresh install exactly the texts of the empty template', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_080);
    const empty = getStarterTemplate('empty')!;
    const { rows: certificates } = await db.query('SELECT * FROM certificate_templates ORDER BY certificate_type');
    for (const t of empty.certificateTemplates) {
      const row = certificates.find(r => r.certificate_type === t.certificateType)!;
      expect({ title: row.title, male: row.body_male, female: row.body_female, pastor: row.sign_pastor, secretary: row.sign_secretary })
        .toEqual({ title: t.title, male: t.bodyMale, female: t.bodyFemale, pastor: t.signPastor, secretary: t.signSecretary });
      // «Textul inițial» restores the neutral text too
      expect({ title: row.default_title, male: row.default_body_male, female: row.default_body_female })
        .toEqual({ title: t.title, male: t.bodyMale, female: t.bodyFemale });
    }
    const { rows: requests } = await db.query('SELECT * FROM certificate_request_templates');
    for (const t of empty.requestTemplates) {
      const row = requests.find(r => r.certificate_type === t.certificateType)!;
      expect([row.body_male, row.body_female, row.default_body_male, row.default_body_female]).toEqual([t.bodyMale, t.bodyFemale, t.bodyMale, t.bodyFemale]);
    }
    const { rows: letters } = await db.query('SELECT * FROM letter_types');
    const letter = empty.letterTypes[0];
    expect(letters).toHaveLength(1);
    expect([letters[0].title, letters[0].body_male, letters[0].body_female, letters[0].body_neutral])
      .toEqual([letter.title, letter.bodyMale, letter.bodyFemale, null]);
    const { rows: legal } = await db.query('SELECT document_type, version, content FROM legal_documents ORDER BY document_type');
    expect(legal).toEqual([
      { document_type: 'privacy_policy', version: '1.0', content: PRIVACY_POLICY_TEXT },
      { document_type: 'terms_of_service', version: '1.0', content: TERMS_OF_SERVICE_TEXT },
    ]);
  });

  it('keeps the roles, ministry roles and committee roles, whose names are editable', async () => {
    const db = await freshDb();
    const before = await documents(db);
    await db.query(MIGRATION_080);
    const after = await documents(db);
    expect(after.roles).toEqual(before.roles);
    expect(after.committeeRoles).toEqual(before.committeeRoles);
    expect(after.ministryRoles).toEqual(before.ministryRoles);
    expect(after.committeeRoles.map(r => r.key)).toContain('pastor');
  });

  it('existing install is untouched', async () => {
    const db = await freshDb();
    await db.query(`INSERT INTO users (email, password) VALUES ('someone@example.test', 'x')`);
    const before = await documents(db);
    await db.query(MIGRATION_080);
    expect(await documents(db)).toEqual(before);
    expect(JSON.stringify(before)).toContain('Penticostal');
  });

  it('existing install keeps the commitments its registration form always showed, a fresh one has none', async () => {
    const existing = await freshDb();
    await existing.query(`INSERT INTO users (email, password) VALUES ('someone@example.test', 'x')`);
    await existing.query(MIGRATION_080);
    const stored = async (db: Client) =>
      (await db.query(`SELECT setting_value FROM church_settings WHERE setting_key = 'membership_commitments'`)).rows;
    expect(JSON.parse((await stored(existing))[0].setting_value)).toEqual(pentecostal.commitments);

    // A church that already set its own list keeps it
    const own = await freshDb();
    await own.query(`INSERT INTO users (email, password) VALUES ('someone@example.test', 'x')`);
    await own.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('membership_commitments', '["Regula noastră"]')`);
    await own.query(MIGRATION_080);
    expect((await stored(own))[0].setting_value).toBe('["Regula noastră"]');

    const fresh = await freshDb();
    await fresh.query(MIGRATION_080);
    expect(await stored(fresh)).toEqual([]);
  });

  it('does not replace a template someone edited, even on a database without users', async () => {
    const db = await freshDb();
    await db.query(`UPDATE certificate_templates SET body_male = '<p>Editat</p>' WHERE certificate_type = 'transfer'`);
    await db.query(`UPDATE certificate_request_templates SET body_female = '<p>Editat</p>' WHERE certificate_type = 'membership'`);
    await db.query(MIGRATION_080);
    expect((await db.query(`SELECT body_male FROM certificate_templates WHERE certificate_type = 'transfer'`)).rows[0].body_male).toBe('<p>Editat</p>');
    expect((await db.query(`SELECT body_female FROM certificate_request_templates WHERE certificate_type = 'membership'`)).rows[0].body_female).toBe('<p>Editat</p>');
    // the untouched ones did become neutral
    expect((await db.query(`SELECT body_male FROM certificate_templates WHERE certificate_type = 'membership'`)).rows[0].body_male).toContain('domnul');
  });

  it('is harmless to run twice on a fresh install', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_080);
    const once = (await documents(db)).certificates.map(r => ({ ...r, updated_at: null }));
    await db.query(MIGRATION_080);
    expect((await documents(db)).certificates.map(r => ({ ...r, updated_at: null }))).toEqual(once);
  });
});
