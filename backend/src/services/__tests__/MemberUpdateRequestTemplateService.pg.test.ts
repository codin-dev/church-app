import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
vi.mock('../SettingsService', () => ({
  SettingsService: class { getSettings = async () => ({ church_name: 'Biserica Exemplu' }); },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { setSavedDomain } from '../../config/publicUrl';
import { MemberUpdateRequestTemplateService } from '../MemberUpdateRequestTemplateService';
import { ValidationError } from '../../utils/errors';

const pg = new ThrowawayPostgres();
let db: Client;
let userId: number;
const service = new MemberUpdateRequestTemplateService();

describe.skipIf(!binDir)('MemberUpdateRequestTemplateService', () => {
  beforeAll(async () => { await pg.start('089'); }, 120000);
  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    userId = await insertUser(db, 'secretar@example.test', await insertMember(db, 'Secretar'));
  });
  afterEach(() => setSavedDomain(null));
  afterAll(() => pg.stop());

  it('lists the four templates as shipped, with the fields', async () => {
    const { templates, fields } = await service.list();
    expect(templates.map(t => t.key)).toEqual(['short_no_account', 'short_with_account', 'email_no_account', 'email_with_account']);
    expect(templates.every(t => t.isDefault && t.updatedAt === null)).toBe(true);
    expect(fields.map(f => f.key)).toContain('link_activare');
  });

  it('saves a short text and restores the shipped one', async () => {
    await service.save('short_with_account', { body: '  Pace, {prenume}!  ' }, userId);
    let template = (await service.list()).templates.find(t => t.key === 'short_with_account')!;
    expect(template).toMatchObject({ body: 'Pace, {prenume}!', isDefault: false, updatedByName: 'Secretar Exemplu' });
    await service.reset('short_with_account', userId);
    template = (await service.list()).templates.find(t => t.key === 'short_with_account')!;
    expect(template.isDefault).toBe(true);
  });

  it('refuses a short text that is too long and an email without subject or text', async () => {
    await expect(service.save('short_no_account', { body: 'x'.repeat(1001) }, userId))
      .rejects.toThrow(new ValidationError('Textul mesajului trebuie să aibă între 1 și 1000 de caractere'));
    await expect(service.save('email_no_account', { subject: ' ', body: '<p>a</p>' }, userId))
      .rejects.toThrow(new ValidationError('Subiectul emailului trebuie să aibă între 1 și 200 de caractere'));
    await expect(service.save('email_no_account', { subject: 'S', body: '<p> </p>' }, userId))
      .rejects.toThrow(new ValidationError('Textul emailului nu poate fi gol'));
    await expect(service.save('fax', { body: 'x' }, userId)).rejects.toThrow(new ValidationError('Model de mesaj necunoscut'));
  });

  it('stores an email text without scripts', async () => {
    await service.save('email_with_account', { subject: 'S', body: '<p>a</p><script>alert(1)</script>' }, userId);
    expect((await service.get('email_with_account')).body).toBe('<p>a</p>');
  });

  it('previews with this installation\'s link and church name', async () => {
    setSavedDomain('exemplu.ro');
    const preview = await service.preview('short_no_account', { body: '{link_activare} {biserica} {prenume}' });
    expect(preview).toEqual({ subject: null, body: 'https://exemplu.ro/claim-account Biserica Exemplu Ana' });
    const email = await service.preview('email_with_account', { subject: 'Pentru {prenume}', body: '<p><span data-field="link_site">x</span></p>' });
    expect(email.subject).toBe('Pentru Ana');
    expect(email.body).toContain('href="https://exemplu.ro"');
  });
});
