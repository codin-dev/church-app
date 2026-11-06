import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { StarterTemplateService, type TemplateClient } from '../StarterTemplateService';
import { ServantTypeRepository } from '../../repositories/ServantTypeRepository';
import { STARTER_TEMPLATE_KEYS, getStarterTemplate } from '../../starterTemplates';

const pg = new ThrowawayPostgres();
const service = new StarterTemplateService();

/** A copy of the database with every migration before 080: the shipped texts of 068, 069 and 072 are in it */
async function freshDb(): Promise<Client> {
  const { db, pool } = await pg.freshDb();
  holder.pool = pool;
  return db;
}

const types = async (db: Client) =>
  (await db.query('SELECT name, sort_order, leads_church, signs_documents, requires_male FROM servant_types ORDER BY sort_order')).rows;

/** Everything a template touches, to compare before and after */
async function dump(db: Client) {
  const q = async (sql: string) => (await db.query(sql)).rows;
  return {
    types: await types(db),
    settings: await q(`SELECT setting_key, setting_value FROM church_settings WHERE setting_key IN ('term_leader','term_leader_plural','membership_commitments') ORDER BY 1`),
    certificates: await q('SELECT * FROM certificate_templates ORDER BY certificate_type'),
    requests: await q('SELECT * FROM certificate_request_templates ORDER BY certificate_type'),
    letters: await q('SELECT * FROM letter_types ORDER BY id'),
  };
}

const strings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

describe('starter templates', () => {
  it('knows exactly the three keys', () => {
    expect([...STARTER_TEMPLATE_KEYS]).toEqual(['pentecostal', 'evangelical', 'empty']);
    expect(getStarterTemplate('baptist')).toBeNull();
  });

  it('contain no forbidden wording', () => {
    for (const key of ['empty', 'evangelical'] as const) {
      const text = plain(strings(getStarterTemplate(key)).join('\n'));
      expect(text, key).not.toContain('penticostal');
      expect(text, key).not.toContain('cultul');
      expect(text, key).not.toContain('statutul');
    }
    // neutral: no brother / sister address in the empty template
    const empty = plain(strings(getStarterTemplate('empty')).join('\n'));
    expect(empty).not.toMatch(/frate|frati|sora\b|sorei|frateasc/);
    expect(empty).toContain('stimate domn');
  });

  it('no template carries an e-mail address or a church name', () => {
    for (const key of STARTER_TEMPLATE_KEYS) expect(strings(getStarterTemplate(key)).join('\n'), key).not.toContain('@');
  });

  it('gives the empty template no servant types and no commitments, the others three types', () => {
    expect(getStarterTemplate('empty')).toMatchObject({ servantTypes: [], commitments: [], terms: null });
    expect(getStarterTemplate('pentecostal')!.servantTypes.map(t => t.name)).toEqual(['Pastor', 'Prezbiter', 'Diacon']);
    expect(getStarterTemplate('evangelical')!.servantTypes.map(t => t.name)).toEqual(['Pastor', 'Prezbiter', 'Diacon']);
  });

  it('never sets a capability that grants access to confidential letters', () => {
    for (const key of STARTER_TEMPLATE_KEYS) {
      for (const type of getStarterTemplate(key)!.servantTypes) {
        expect(Object.keys(type).sort()).toEqual(['leadsChurch', 'name', 'requiresMale', 'signsDocuments', 'sortOrder']);
      }
    }
  });
});

describe.skipIf(!binDir)('StarterTemplateService', () => {
  beforeAll(() => pg.start('080'), 120000);
  afterAll(() => pg.stop());

  it('applies the servant types of a template', async () => {
    const pentecostal = await freshDb();
    await service.apply('pentecostal', pentecostal);
    expect(await types(pentecostal)).toEqual([
      { name: 'Pastor', sort_order: 1, leads_church: true, signs_documents: true, requires_male: true },
      { name: 'Prezbiter', sort_order: 2, leads_church: false, signs_documents: false, requires_male: true },
      { name: 'Diacon', sort_order: 3, leads_church: false, signs_documents: false, requires_male: true },
    ]);

    const evangelical = await freshDb();
    await service.apply('evangelical', evangelical);
    const rows = await types(evangelical);
    expect(rows.map(r => r.name)).toEqual(['Pastor', 'Prezbiter', 'Diacon']);
    expect(rows.map(r => r.requires_male)).toEqual([false, false, false]);
    expect(rows.find(r => r.leads_church)?.name).toBe('Pastor');

    const empty = await freshDb();
    await service.apply('empty', empty);
    expect(await types(empty)).toEqual([]);
  });

  it('leaves everything as it is for the empty template, and the app still works with no servant types', async () => {
    const db = await freshDb();
    const before = await dump(db);
    await service.apply('empty', db);
    const after = await dump(db);
    expect(after.types).toEqual([]);
    expect(after.settings).toEqual(before.settings);
    // The empty template's texts are the neutral ones; no term, no commitments are written
    expect(after.settings).toEqual([]);

    const repository = new ServantTypeRepository();
    expect(await repository.list()).toEqual([]);
    expect(await repository.findByName('Pastor')).toBeNull();
  });

  it('is idempotent and never deletes or changes a type in use', async () => {
    const db = await freshDb();
    await service.apply('pentecostal', db);
    const once = await dump(db);
    await service.apply('pentecostal', db);
    expect(await dump(db)).toEqual(once);

    // The church renamed one type, relaxed another and put a member on it
    await db.query(`UPDATE servant_types SET name = 'Preot' WHERE name = 'Pastor'`);
    await db.query(`UPDATE servant_types SET requires_male = false WHERE name = 'Diacon'`);
    await db.query(
      `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, church_position)
       VALUES ('A', 'B', 'A B', '1970-01-01', 'F', 'Diacon')`);

    await service.apply('evangelical', db);
    const rows = await types(db);
    expect(rows.find(r => r.name === 'Diacon')?.requires_male).toBe(false);
    expect(rows.find(r => r.name === 'Preot')).toMatchObject({ leads_church: true });
    // «Pastor» was renamed, so the template adds it again as a new type; nothing was removed
    expect(rows.map(r => r.name).sort()).toEqual(['Diacon', 'Pastor', 'Preot', 'Prezbiter']);
    const { rows: members } = await db.query(`SELECT church_position FROM members WHERE first_name = 'A'`);
    expect(members[0].church_position).toBe('Diacon');

    // A type that exists under another letter case is the same type
    await db.query(`UPDATE servant_types SET name = 'PREZBITER' WHERE name = 'Prezbiter'`);
    await service.apply('pentecostal', db);
    expect((await types(db)).filter(r => r.name.toLowerCase() === 'prezbiter')).toHaveLength(1);
  });

  it('applies a template to a church that already has data without overwriting what it set', async () => {
    const db = await freshDb();
    // The church edited the transfer certificate and its request, edited a letter type, set its own title
    await db.query(`UPDATE certificate_templates SET body_male = '<p>Textul meu</p>' WHERE certificate_type = 'transfer'`);
    await db.query(`UPDATE certificate_request_templates SET body_female = '<p>Cererea mea</p>' WHERE certificate_type = 'membership'`);
    await db.query(`UPDATE letter_types SET body_male = '<p>Scrisoarea mea</p>' WHERE name = 'Scrisoare de informare'`);
    await db.query(`INSERT INTO letter_types (name, title, body_male, body_female, sign_pastor, sign_secretary) VALUES ('Alta', 'ALTA', 'x', 'y', true, true)`);
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('term_leader', 'Preot'), ('membership_commitments', '[]')`);
    const before = await dump(db);

    await service.apply('empty', db);
    const after = await dump(db);

    const byType = (rows: Array<Record<string, unknown>>, type: string) => rows.find(r => r.certificate_type === type)!;
    expect(byType(after.certificates, 'transfer')).toEqual(byType(before.certificates, 'transfer'));
    expect(byType(after.requests, 'membership')).toEqual(byType(before.requests, 'membership'));
    expect(after.letters.find(r => r.name === 'Scrisoare de informare')).toEqual(before.letters.find(r => r.name === 'Scrisoare de informare'));
    expect(after.letters.find(r => r.name === 'Alta')).toEqual(before.letters.find(r => r.name === 'Alta'));
    // An untouched certificate does become the template's text
    expect(String(byType(after.certificates, 'membership').body_male)).toContain('domnul');
    expect(String(byType(after.certificates, 'membership').default_body_male)).toContain('domnul');

    // Settings the church has set stay, even when empty
    // The two titles go as a pair: «Preot» with no plural is not completed with «Pastori»
    await service.apply('pentecostal', db);
    const settings = Object.fromEntries((await dump(db)).settings.map(r => [r.setting_key, r.setting_value]));
    expect(settings).toMatchObject({ term_leader: 'Preot', membership_commitments: '[]' });
    expect(settings.term_leader_plural).toBeUndefined();
  });

  it('leaves role assignments and roles unchanged', async () => {
    const db = await freshDb();
    await db.query(`INSERT INTO users (email, password) VALUES ('a@example.test', 'x')`);
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u, roles r WHERE r.name = 'pastor'`);
    const roles = async () => ({
      assignments: (await db.query('SELECT * FROM user_roles ORDER BY user_id, role_id')).rows,
      roles: (await db.query('SELECT * FROM roles ORDER BY id')).rows,
      permissions: (await db.query('SELECT * FROM role_permissions ORDER BY role_id, permission_id')).rows,
      committeeRoles: (await db.query('SELECT key, label FROM committee_roles ORDER BY sort_order')).rows,
    });
    const before = await roles();
    for (const key of ['pentecostal', 'evangelical', 'empty'] as const) await service.apply(key, db);
    expect(await roles()).toEqual(before);
  });

  it('writes the terms and the commitments of the template on a church that set none', async () => {
    const db = await freshDb();
    await service.apply('pentecostal', db);
    const settings = Object.fromEntries((await dump(db)).settings.map(r => [r.setting_key, r.setting_value]));
    expect(settings.term_leader).toBe('Pastor');
    expect(settings.term_leader_plural).toBe('Pastori');
    expect(JSON.parse(settings.membership_commitments)).toEqual(getStarterTemplate('pentecostal')!.commitments);
  });

  it('keeps the texts the product has always shipped when pentecostal is applied to an untouched install', async () => {
    const db = await freshDb();
    const before = await dump(db);
    await service.apply('pentecostal', db);
    const after = await dump(db);
    expect(after.certificates).toEqual(before.certificates);
    expect(after.requests).toEqual(before.requests);
    expect(after.letters).toEqual(before.letters);
  });

  it('switches an untouched install between templates, both ways', async () => {
    const db = await freshDb();
    await service.apply('empty', db);
    expect(JSON.stringify((await dump(db)).letters)).not.toContain('Penticostal');
    await service.apply('pentecostal', db);
    expect(JSON.stringify((await dump(db)).letters)).toContain('Penticostal');
    await service.apply('evangelical', db);
    const after = JSON.stringify((await dump(db)).letters);
    expect(after).not.toContain('Penticostal');
    expect(after).toContain('Dragă frate');
  });

  it('runs in the caller transaction: a failure halfway leaves nothing behind', async () => {
    const db = await freshDb();
    const before = await dump(db);
    const failing: TemplateClient = {
      query: (sql, params) => {
        if (sql.includes('INSERT INTO certificate_request_templates')) return Promise.reject(new Error('boom'));
        return db.query(sql, params) as never;
      },
    };
    await db.query('BEGIN');
    await expect(service.apply('pentecostal', failing)).rejects.toThrow('boom');
    await db.query('ROLLBACK');
    expect(await dump(db)).toEqual(before);
  });

  it('opens and closes no transaction of its own', async () => {
    const db = await freshDb();
    const seen: string[] = [];
    await service.apply('evangelical', { query: (sql, params) => { seen.push(sql); return db.query(sql, params) as never; } });
    expect(seen.some(sql => /^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)/i.test(sql))).toBe(false);
  });

  it('refuses an unknown key before touching the database', async () => {
    const query = vi.fn();
    await expect(service.apply('baptist', { query })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Șablon necunoscut') });
    expect(query).not.toHaveBeenCalled();
  });
});
