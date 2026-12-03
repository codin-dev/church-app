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
import { ReleaseNoticeRepository, recordRunningVersionOnStart } from '../ReleaseNoticeRepository';

const pg = new ThrowawayPostgres();
let db: Client;
const repo = new ReleaseNoticeRepository();

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
}
const newUser = async (email: string) =>
  (await db.query(`INSERT INTO users (email, password, is_active) VALUES ($1, 'x', true) RETURNING id`, [email])).rows[0].id as number;
const historyCount = async () => Number((await db.query(`SELECT count(*) FROM app_version_history`)).rows[0].count);

describe.skipIf(!binDir)('release notice repository', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('the first start writes one row with no previous version', async () => {
    await fixture();
    await repo.recordRunningVersion('1.5.0');
    expect(await historyCount()).toBe(1);
    expect((await db.query(`SELECT previous_version FROM app_version_history`)).rows[0].previous_version).toBeNull();
    expect(await repo.lastUpgrade('1.5.0')).toEqual({ from: null, rolledBack: false });
  });

  it('the same version again keeps one row', async () => {
    await fixture();
    await repo.recordRunningVersion('1.5.0');
    await repo.recordRunningVersion('1.5.0');
    expect(await historyCount()).toBe(1);
  });

  it('an upgrade remembers the version it came from', async () => {
    await fixture();
    await repo.recordRunningVersion('1.2.0');
    await repo.recordRunningVersion('1.5.0');
    expect(await historyCount()).toBe(2);
    expect(await repo.lastUpgrade('1.5.0')).toEqual({ from: '1.2.0', rolledBack: false });
  });

  it('a rollback is not reported as an upgrade, but as a rollback', async () => {
    await fixture();
    await repo.recordRunningVersion('1.5.0');
    await repo.recordRunningVersion('1.4.1');
    expect(await repo.lastUpgrade('1.4.1')).toEqual({ from: null, rolledBack: true });
  });

  it('an upgrade after a rollback is an upgrade again', async () => {
    await fixture();
    await repo.recordRunningVersion('1.5.0');
    await repo.recordRunningVersion('1.4.1');
    await repo.recordRunningVersion('1.5.0');
    expect(await repo.lastUpgrade('1.5.0')).toEqual({ from: '1.4.1', rolledBack: false });
  });

  it('a version that is not a release is not written', async () => {
    await fixture();
    await repo.recordRunningVersion('dev');
    expect(await historyCount()).toBe(0);
  });

  it('recording on start uses the running version and never throws', async () => {
    await fixture();
    const before = process.env.APP_VERSION;
    process.env.APP_VERSION = '2.0.0';
    try {
      await recordRunningVersionOnStart();
      expect(await historyCount()).toBe(1);
      await db.query(`DROP TABLE app_version_history`);
      await expect(recordRunningVersionOnStart()).resolves.toBeUndefined();
    } finally {
      if (before === undefined) delete process.env.APP_VERSION; else process.env.APP_VERSION = before;
    }
  });

  it('marking a notice seen twice keeps one row with the last version', async () => {
    await fixture();
    const user = await newUser('a@example.test');
    expect(await repo.seen(user)).toEqual({ updateAvailable: null, whatsNew: null });
    await repo.markSeen(user, 'update_available', '1.3.0');
    await repo.markSeen(user, 'update_available', '1.4.0');
    await repo.markSeen(user, 'whats_new', '1.2.0');
    expect(await repo.seen(user)).toEqual({ updateAvailable: '1.4.0', whatsNew: '1.2.0' });
    expect(Number((await db.query(`SELECT count(*) FROM release_notice_seen WHERE user_id = $1`, [user])).rows[0].count)).toBe(2);
  });

  it('deleting the user removes its rows', async () => {
    await fixture();
    const user = await newUser('b@example.test');
    await repo.markSeen(user, 'whats_new', '1.2.0');
    await db.query(`DELETE FROM users WHERE id = $1`, [user]);
    expect(Number((await db.query(`SELECT count(*) FROM release_notice_seen`)).rows[0].count)).toBe(0);
  });
});
