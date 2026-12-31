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
import { NotificationPreferencesService } from '../../services/NotificationPreferencesService';
import { ApprovalAlertSettings } from '../../services/ApprovalAlertSettings';
import { SettingsService } from '../../services/SettingsService';
import { ApprovalAlertRepository } from '../ApprovalAlertRepository';
import { NotificationRecipientsRepository } from '../NotificationRecipientsRepository';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('notification preferences', () => {
  beforeAll(async () => {
    await pg.start('088');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  }, 120000);
  afterAll(() => pg.stop());

  it('gives a new account email and push on, SMS off, prompt not answered', async () => {
    const user = await insertUser(db, 'new@example.test', null);
    const row = (await db.query(
      'SELECT notify_email, notify_push, notify_sms, notification_prompt_answered_at FROM users WHERE id = $1', [user])).rows[0];
    expect(row).toEqual({ notify_email: true, notify_push: true, notify_sms: false, notification_prompt_answered_at: null });
  });

  it('reads the account choices with member and phone facts', async () => {
    const withPhone = await insertUser(db, 'a@example.test', await insertMember(db, 'Ana', '0712345678'));
    const noPhone = await insertUser(db, 'b@example.test', await insertMember(db, 'Dan', '  '));
    const staff = await insertUser(db, 'c@example.test', null);
    const service = new NotificationPreferencesService();
    expect(await service.get(withPhone)).toEqual({ email: true, push: true, sms: false, promptAnswered: false, hasMember: true, hasPhone: true });
    expect((await service.get(noPhone)).hasPhone).toBe(false);
    expect(await service.get(staff)).toMatchObject({ hasMember: false, hasPhone: false });
  });

  it('saves the three choices and marks the prompt answered', async () => {
    const user = await insertUser(db, 'd@example.test', await insertMember(db, 'Ioana', '0712345679'));
    const saved = await new NotificationPreferencesService().save(user, { email: false, push: true, sms: true });
    expect(saved).toMatchObject({ email: false, push: true, sms: true, promptAnswered: true });
  });

  it('lists recipients with their active account and leaves out members without one', async () => {
    const withAccount = await insertMember(db, 'Radu', '0711111111');
    const noAccount = await insertMember(db, 'Vlad');
    const inactive = await insertMember(db, 'Sorin');
    const account = await insertUser(db, 'r1@example.test', withAccount);
    await db.query('UPDATE users SET notify_sms = true WHERE id = $1', [account]);
    const off = await insertUser(db, 's@example.test', inactive);
    await db.query('UPDATE users SET is_active = false WHERE id = $1', [off]);

    const map = await new NotificationRecipientsRepository().forMembers([withAccount, noAccount, inactive]);
    expect([...map.keys()]).toEqual([withAccount]);
    expect(map.get(withAccount)).toEqual({ memberId: withAccount, phone: '0711111111', accounts: [
      { userId: account, email: 'r1@example.test', email_on: true, push_on: true, sms_on: true },
    ] });
  });

  it('includes all active admins and permitted approvers once, honoring their channel choices', async () => {
    const repo = new ApprovalAlertRepository();
    const admin = await insertUser(db, 'admin-alert@example.test', null);
    const staff = await insertUser(db, 'staff-alert@example.test', await insertMember(db, 'Ion', '+40722000001'));
    const inactive = await insertUser(db, 'inactive-alert@example.test', null);
    await db.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT $1, id FROM roles WHERE name IN ('admin', 'pastor')`, [admin]);
    await db.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT $1, id FROM roles WHERE name = 'secretary'`, [staff]);
    await db.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT $1, id FROM roles WHERE name = 'admin'`, [inactive]);
    await db.query('UPDATE users SET is_active = false WHERE id = $1', [inactive]);
    await new NotificationPreferencesService().save(staff, { email: false, push: false, sms: true });
    const alerts = await repo.approvers('approve_account_claims');
    expect(alerts.filter(row => row.id === admin)).toEqual([
      { id: admin, email: 'admin-alert@example.test', push: true, phone: null },
    ]);
    expect(alerts).toContainEqual({ id: staff, email: null, push: false, phone: '+40722000001' });
    expect(alerts.some(row => row.id === inactive)).toBe(false);
    expect(await repo.requester(inactive)).toEqual([]);
    expect((await repo.approvers('unassigned_permission')).map(row => row.id)).toContain(admin);
  });

  it('round-trips edits without publishing templates to general settings readers', async () => {
    const user = await insertUser(db, 'editor@example.test', null);
    const service = new ApprovalAlertSettings();
    const draft = structuredClone(await service.read());
    draft.rules[0].body = 'Verificați cererea nouă.';
    await service.save(draft, user);
    expect(await service.read()).toEqual(draft);
    expect(await new SettingsService().getSettings()).not.toHaveProperty('approval_alerts');
  });
});
