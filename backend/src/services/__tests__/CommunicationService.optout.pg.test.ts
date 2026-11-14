import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { CommunicationService } from '../CommunicationService';
import { EmailService } from '../EmailService';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('bulk messages and the members\' choices', () => {
  let noAccount: number;
  let emailOn: number;
  let emailOff: number;

  beforeAll(async () => {
    await pg.start('087');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    noAccount = await insertMember(db, 'Ana');
    emailOn = await insertMember(db, 'Dan');
    emailOff = await insertMember(db, 'Ioana');
    for (const [id, email] of [[noAccount, 'ana@example.test'], [emailOn, 'dan@example.test'], [emailOff, 'ioana@example.test']] as const) {
      await db.query('UPDATE members SET email = $2 WHERE id = $1', [id, email]);
    }
    await insertUser(db, 'dan.account@example.test', emailOn);
    const off = await insertUser(db, 'ioana.account@example.test', emailOff);
    await db.query('UPDATE users SET notify_email = false, notify_push = false WHERE id = $1', [off]);
    await db.query(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://push.example.test/1', 'k', 'a')`, [off]);
  }, 120000);
  afterAll(() => pg.stop());

  it('skips a member whose account turned email off and counts them as skipped', async () => {
    const send = vi.spyOn(EmailService.prototype, 'sendBulkMessage').mockImplementation(async recipients => (
      { sent: recipients.length, failed: 0, skipped: 0, failedEmails: [] }));
    const sender = await insertUser(db, 'staff@example.test', null);
    const result = await new CommunicationService().sendBulkEmail([noAccount, emailOn, emailOff], 'Anunț', 'Text', {}, sender);
    expect(send.mock.calls[0][0].map(r => r.email).sort()).toEqual(['ana@example.test', 'dan@example.test']);
    expect(result).toMatchObject({ sent: 2, skipped: 1 });
  });

  it('leaves opted-out members out of the email preview and the push count', async () => {
    const preview = await new CommunicationService().getEmailRecipients({});
    expect(preview.recipients.map(r => r.email)).not.toContain('ioana@example.test');
    expect(preview.total).toBe(2);
    expect(await new CommunicationService().countPushRecipients({})).toBe(0);
  });
});
