import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({
  pool: null as null | import('pg').Pool,
  settings: {} as Record<string, string>,
  sms: { ready: true, sends: true, sent: [] as Array<[string, string]> },
  email: { configured: true, sends: true, sent: [] as Array<{ to: string; subject: string; html: string }> },
}));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
vi.mock('../SettingsService', () => ({
  SettingsService: class { getSettings = async () => holder.settings; },
}));
vi.mock('../../utils/smsService', () => ({ smsService: { isReady: async () => holder.sms.ready } }));
vi.mock('../EmailService', () => ({ EmailService: class { isConfigured = async () => holder.email.configured; } }));
vi.mock('../../repositories/NotificationQueueRepository', () => ({
  queue: { enqueue: async (job: { channel: 'sms' | 'email'; to: string; text: string; subject: string; html: string }) => {
    if (!holder[job.channel].sends) throw new Error('Queue unavailable');
    if (job.channel === 'sms') holder.sms.sent.push([job.to, job.text]);
    else holder.email.sent.push(job);
  } },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { MemberUpdateRequestService } from '../MemberUpdateRequestService';
import { ValidationError } from '../../utils/errors';
import { MemberUpdateRequestRepository } from '../../repositories/MemberUpdateRequestRepository';

const pg = new ThrowawayPostgres();
let db: Client;
let actor: { userId: number };
const service = new MemberUpdateRequestService();

const setEmail = (id: number, email: string) => db.query('UPDATE members SET email = $2 WHERE id = $1', [id, email]);
const tagsOf = async (id: number) => (await db.query(
  `SELECT t.name FROM member_tag_assignments a JOIN member_tags t ON t.id = a.tag_id WHERE a.member_id = $1`, [id])).rows.map(r => r.name);

describe.skipIf(!binDir)('MemberUpdateRequestService', () => {
  beforeAll(async () => { await pg.start('089'); }, 120000);
  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    const secretary = await insertMember(db, 'Ion', '0722 000 111');
    actor = { userId: await insertUser(db, 'secretar@example.test', secretary) };
    holder.settings = { church_name: 'Biserica Exemplu', secretary_member_id: String(secretary) };
    Object.assign(holder.sms, { ready: true, sends: true, sent: [] });
    Object.assign(holder.email, { configured: true, sends: true, sent: [] });
  });
  afterAll(() => pg.stop());

  it('picks the text by whether the member has an account', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    let context = await service.context(ana);
    expect(context.variant).toBe('no_account');
    expect(context.shortText).toContain('/claim-account');
    expect(context.shortText).toContain('0722 000 111');
    expect(context.shortText).toContain('Ion Exemplu, secretar Biserica Exemplu');
    expect(context.shortText.startsWith('Pace, Ana!')).toBe(true);
    expect(context.whatsappUrl).toMatch(/^https:\/\/wa\.me\/40733123456\?text=Pace%2C%20Ana!/);
    await insertUser(db, 'ana@example.test', ana);
    context = await service.context(ana);
    expect(context.variant).toBe('with_account');
    expect(context.shortText).not.toContain('/claim-account');
  });

  it('refuses to send without a secretary, or with one who has no phone', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    holder.settings = { church_name: 'Biserica Exemplu' };
    const noSecretary = 'Alegeți secretarul în Slujitori biserică → Semnatari documente, apoi trimiteți cererea.';
    expect((await service.context(ana)).blocked).toBe(noSecretary);
    await expect(service.send(ana, ['sms'], actor)).rejects.toThrow(new ValidationError(noSecretary));
    holder.settings = { church_name: 'Biserica Exemplu', secretary_member_id: String(await insertMember(db, 'Fara')) };
    expect((await service.context(ana)).blocked)
      .toBe('Secretarul ales nu are telefon în fișă. Completați-l, apoi trimiteți cererea.');
  });

  it('offers only the channels the member can receive, and says why one is off', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    await setEmail(ana, 'ana.0733123456@temp.invalid');
    holder.sms.ready = false;
    expect((await service.context(ana)).channels).toEqual([
      { channel: 'whatsapp', available: true, reason: null },
      { channel: 'sms', available: false, reason: 'SMS-ul nu este configurat (Setări → SMS).' },
    ]);
    const dan = await insertMember(db, 'Dan');
    await setEmail(dan, 'dan@example.test');
    holder.email.configured = false;
    expect((await service.context(dan)).channels).toEqual([
      { channel: 'email', available: false, reason: 'Emailul nu este configurat (Setări → Email).' },
    ]);
    expect((await service.context(await insertMember(db, 'Nimic'))).channels).toEqual([]);
  });

  it('warns when the member cannot activate an account with the contacts on the record', async () => {
    const parent = await insertMember(db, 'Mama', '0744 555 666');
    const child = await insertMember(db, 'Copil', '0744 555 666');
    await db.query('UPDATE members SET is_registered_member = (id = $1) WHERE id IN ($1, $2)', [parent, child]);
    expect((await service.context(child)).warnings).toEqual([
      'Cu datele de contact din fișă, membrul nu își poate activa singur contul (de exemplu, telefonul este al unui părinte). Puteți trimite cererea, dar va avea nevoie de ajutor.',
    ]);
    expect((await service.context(parent)).warnings).toEqual([]);
  });

  it('warns about an account that waits for approval or is turned off', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    const user = await insertUser(db, 'ana@example.test', ana);
    await db.query(`UPDATE users SET approval_status = 'pending' WHERE id = $1`, [user]);
    expect((await service.context(ana)).warnings)
      .toEqual(['Contul membrului așteaptă aprobarea. Aprobați-l înainte, ca să poată intra în cont.']);
    await db.query(`UPDATE users SET approval_status = 'approved', is_active = false WHERE id = $1`, [user]);
    expect((await service.context(ana)).warnings)
      .toEqual(['Contul membrului este dezactivat. Activați-l înainte, ca să poată intra în cont.']);
  });

  it('records the channels that went out, tags the member, and keeps one history entry', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    holder.sms.sends = false;
    expect(await service.send(ana, ['sms', 'whatsapp'], actor)).toEqual({ results: { sms: 'failed', whatsapp: 'opened' }, tagged: true, recorded: true });
    expect((await db.query('SELECT channel, sent_by FROM member_update_requests WHERE member_id = $1', [ana])).rows)
      .toEqual([{ channel: 'whatsapp', sent_by: actor.userId }]);
    expect(await tagsOf(ana)).toEqual(['Necesită actualizare']);
    const audit = (await db.query(
      `SELECT action, tx_id FROM audit_log WHERE subject_member_id = $1 AND action IN ('update_request_sent', 'tag_added')`, [ana])).rows;
    expect(audit.map(r => r.action).sort()).toEqual(['tag_added', 'update_request_sent']);
    expect(new Set(audit.map(r => r.tx_id)).size).toBe(1);
    expect((await service.context(ana)).lastRequest).toMatchObject({ channels: ['whatsapp'] });
  });

  it('sends the email to the member, and writes nothing when every channel failed', async () => {
    const dan = await insertMember(db, 'Dan', '0733 999 888');
    await setEmail(dan, 'dan@example.test');
    expect((await service.send(dan, ['email', 'sms'], actor)).results).toEqual({ email: 'queued', sms: 'queued' });
    expect(holder.email.sent[0]).toMatchObject({ to: 'dan@example.test', subject: 'Actualizarea datelor din registrul bisericii' });
    expect(holder.email.sent[0].html).toContain('Activează contul</a>');
    expect(holder.sms.sent[0][0]).toBe('+40733999888');
    expect((await service.context(dan)).lastRequest?.channels).toEqual(['email', 'sms']);

    const ion = await insertMember(db, 'Ionel', '0733 111 222');
    holder.sms.sends = false;
    expect(await service.send(ion, ['sms'], actor)).toEqual({ results: { sms: 'failed' }, tagged: false, recorded: false });
    expect(await tagsOf(ion)).toEqual([]);
    expect((await db.query('SELECT 1 FROM member_update_requests WHERE member_id = $1', [ion])).rowCount).toBe(0);
  });

  it('refuses a channel that is not available or an empty list', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    await expect(service.send(ana, ['email'], actor)).rejects.toThrow(new ValidationError('Canal indisponibil: Email'));
    holder.sms.ready = false;
    await expect(service.send(ana, ['sms'], actor)).rejects.toThrow(new ValidationError('Canal indisponibil: SMS'));
    await expect(service.send(ana, [], actor)).rejects.toThrow(new ValidationError('Alegeți cel puțin un canal'));
  });

  it('does not know a deleted member', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    await db.query('UPDATE members SET deleted = true WHERE id = $1', [ana]);
    await expect(service.context(ana)).rejects.toMatchObject({ statusCode: 404, message: 'Membrul nu există' });
    await expect(service.send(ana, ['whatsapp'], actor)).rejects.toMatchObject({ statusCode: 404, message: 'Membrul nu există' });
  });

  it('still reports what went out when recording it fails, so nobody sends it twice', async () => {
    const ana = await insertMember(db, 'Ana', '0733 123 456');
    const record = vi.spyOn(MemberUpdateRequestRepository.prototype, 'record').mockRejectedValueOnce(new Error('db down'));
    expect(await service.send(ana, ['sms'], actor)).toEqual({ results: { sms: 'queued' }, tagged: false, recorded: false });
    expect(holder.sms.sent).toHaveLength(1);
    expect(await tagsOf(ana)).toEqual([]);
    record.mockRestore();
  });
});
