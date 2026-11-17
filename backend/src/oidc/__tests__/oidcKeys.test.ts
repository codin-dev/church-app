import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { loadOidcKeys, resetOidcKeysCache } from '../oidcKeys';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('oidcKeys', () => {
  beforeAll(() => {
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    return pg.start('089');
  }, 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    const f = await pg.freshDb();
    db = f.db;
    holder.pool = f.pool;
    resetOidcKeysCache();
  });

  it('generates and stores keys once', async () => {
    const first = await loadOidcKeys();
    resetOidcKeysCache();
    const second = await loadOidcKeys();
    expect(first.jwks.keys).toHaveLength(1);
    expect(first.jwks.keys[0]).toMatchObject({ kty: 'EC', crv: 'P-256', alg: 'ES256', use: 'sig' });
    expect(second.jwks.keys[0].kid).toBe(first.jwks.keys[0].kid);
    expect(second.cookieKeys).toEqual(first.cookieKeys);
    expect(first.cookieKeys).toHaveLength(1);
    const { rows } = await db.query('SELECT name FROM app_keys ORDER BY name');
    expect(rows.map(r => r.name)).toEqual(['oidc_cookie_key', 'oidc_signing_jwk']);
  });

  it('stores the private key encrypted', async () => {
    const keys = await loadOidcKeys();
    const { rows } = await db.query(`SELECT value FROM app_keys WHERE name = 'oidc_signing_jwk'`);
    expect(rows[0].value).not.toContain('"d":');
    expect(rows[0].value).not.toContain(keys.jwks.keys[0].d as string);
    const cookie = await db.query(`SELECT value FROM app_keys WHERE name = 'oidc_cookie_key'`);
    expect(cookie.rows[0].value).not.toContain(keys.cookieKeys[0]);
  });

  it('two racing loads end with the same keys', async () => {
    const [a, b] = await Promise.all([loadOidcKeys(), (resetOidcKeysCache(), loadOidcKeys())]);
    expect(a.jwks.keys[0].kid).toBe(b.jwks.keys[0].kid);
    expect(a.cookieKeys).toEqual(b.cookieKeys);
  });
});
