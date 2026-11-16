import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember } from '../../test/pgFixtures';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('member update request tables', () => {
  beforeAll(async () => {
    await pg.start('089');
    db = (await pg.freshDb()).db;
  }, 120000);
  afterAll(() => pg.stop());

  it('ships the four default texts, each restorable', async () => {
    const rows = (await db.query(
      'SELECT key, subject, default_subject, body, default_body FROM member_update_request_templates ORDER BY key')).rows;
    expect(rows.map(r => r.key)).toEqual(['email_no_account', 'email_with_account', 'short_no_account', 'short_with_account']);
    for (const row of rows) {
      expect(row.body).toBe(row.default_body);
      expect(row.subject).toBe(row.default_subject);
    }
    const byKey = Object.fromEntries(rows.map(r => [r.key, r]));
    expect(byKey.email_no_account.subject).toBe('Actualizarea datelor din registrul bisericii');
    expect(byKey.email_with_account.subject).toBe('Actualizarea datelor din registrul bisericii');
    expect(byKey.short_no_account.subject).toBeNull();
    expect(byKey.short_no_account.body.startsWith(
      'Pace, {prenume}! Datele dumneavoastră din registrul bisericii sunt incomplete')).toBe(true);
    expect(byKey.short_no_account.body).toContain('{link_activare}');
    expect(byKey.short_with_account.body).toContain('{link_site}');
    expect(byKey.short_with_account.body).not.toContain('{link_activare}');
    expect(byKey.email_no_account.body).toContain('data-field="link_activare"');
    expect(byKey.email_with_account.body).toContain('data-field="link_site"');
  });

  it('records each request in the member history, one transaction together', async () => {
    const member = await insertMember(db, 'Ana');
    await db.query('BEGIN');
    await db.query(`INSERT INTO member_update_requests (member_id, channel) VALUES ($1, 'sms'), ($1, 'whatsapp')`, [member]);
    await db.query('COMMIT');
    const rows = (await db.query(
      `SELECT entity_type, entity_id, action, changes, tx_id FROM audit_log
       WHERE subject_member_id = $1 AND action = 'update_request_sent' ORDER BY id`, [member])).rows;
    expect(rows.map(({ tx_id, ...rest }) => rest)).toEqual([
      { entity_type: 'member', entity_id: member, action: 'update_request_sent', changes: { channel: { from: null, to: 'sms' } } },
      { entity_type: 'member', entity_id: member, action: 'update_request_sent', changes: { channel: { from: null, to: 'whatsapp' } } },
    ]);
    expect(rows[0].tx_id).toBe(rows[1].tx_id);
  });

  it('refuses an unknown channel', async () => {
    const member = await insertMember(db, 'Dan');
    await expect(db.query(`INSERT INTO member_update_requests (member_id, channel) VALUES ($1, 'fax')`, [member]))
      .rejects.toThrow();
  });
});
