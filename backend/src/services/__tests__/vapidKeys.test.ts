import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: { query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args) },
}));

import type { Client } from 'pg';
import { ThrowawayPostgres, binDir, mustRun } from '../../test/throwawayPostgres';
import { currentVapidKeys, loadVapidKeys } from '../vapidKeys';

const pg = new ThrowawayPostgres();
let db: Client;

const envPair = { VAPID_PUBLIC_KEY: 'env-public', VAPID_PRIVATE_KEY: 'env-private' };
const rows = async () => (await db.query('SELECT name, value FROM app_keys ORDER BY name')).rows;

describe.skipIf(!binDir && !mustRun)('vapidKeys', () => {
  beforeAll(() => {
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    return pg.start('085');
  }, 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    ({ db, pool: holder.pool } = await pg.freshDb());
  });

  it('generates and stores a pair on an empty table, keeping the private key encrypted', async () => {
    const keys = await loadVapidKeys({});
    expect(keys.source).toBe('database');
    expect(keys.publicKey).toBeTruthy();
    expect(keys.privateKey).toBeTruthy();
    const stored = await rows();
    expect(stored.map(r => r.name)).toEqual(['vapid_private', 'vapid_public']);
    expect(stored[0].value).not.toBe(keys.privateKey);
    expect(stored[0].value).not.toContain(keys.privateKey);
    expect(stored[1].value).toBe(keys.publicKey);
    expect(currentVapidKeys()).toEqual({ publicKey: keys.publicKey, privateKey: keys.privateKey });
  });

  it('returns the same pair on the next load', async () => {
    const first = await loadVapidKeys({});
    const second = await loadVapidKeys({});
    expect(second).toEqual(first);
    expect(await rows()).toHaveLength(2);
  });

  it('uses the environment pair and leaves the table untouched when both values are set', async () => {
    const keys = await loadVapidKeys(envPair);
    expect(keys).toEqual({ publicKey: 'env-public', privateKey: 'env-private', source: 'env' });
    expect(currentVapidKeys()).toEqual({ publicKey: 'env-public', privateKey: 'env-private' });
    expect(await rows()).toHaveLength(0);
  });

  it('ignores a lone environment value and uses the database pair', async () => {
    const keys = await loadVapidKeys({ VAPID_PUBLIC_KEY: 'env-public' });
    expect(keys.source).toBe('database');
    expect(keys.publicKey).not.toBe('env-public');
    expect(await rows()).toHaveLength(2);
  });

  it('gives two concurrent loads on an empty table the same pair and stores one pair', async () => {
    const [a, b] = await Promise.all([loadVapidKeys({}), loadVapidKeys({})]);
    expect(b).toEqual(a);
    expect(await rows()).toHaveLength(2);
  });
});
