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
import { PgAdapter, purgeExpiredOidcPayloads, revokeOidcForAccount, revokeOidcForClient } from '../PgAdapter';
import { OidcClientRepository } from '../OidcClientRepository';

const pg = new ThrowawayPostgres();
let db: Client;

async function fresh() {
  const f = await pg.freshDb();
  db = f.db;
  holder.pool = f.pool;
}

const newClient = (clientId = 'hub-1') => ({
  clientId,
  clientSecret: 'plain-secret',
  redirectUris: ['https://hub.example.com/cb'],
  postLogoutRedirectUris: ['https://hub.example.com/bye'],
  hubUrl: 'https://hub.example.com',
  hubName: 'Hub',
  createdBy: null,
});

describe.skipIf(!binDir)('PgAdapter', () => {
  beforeAll(() => {
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    return pg.start('090');
  }, 120000);
  afterAll(() => pg.stop());

  it('stores and finds a payload by id, uid and grant', async () => {
    await fresh();
    const adapter = new PgAdapter('Session');
    await adapter.upsert('s1', { accountId: '7', grantId: 'g1', uid: 'u1', foo: 'bar' }, 60);
    expect(await adapter.find('s1')).toMatchObject({ foo: 'bar', accountId: '7' });
    expect(await adapter.findByUid('u1')).toMatchObject({ foo: 'bar' });
    const row = (await db.query(`SELECT account_id, grant_id, uid, expires_at FROM oidc_payloads WHERE id = 's1'`)).rows[0];
    expect(row).toMatchObject({ account_id: '7', grant_id: 'g1', uid: 'u1' });
    expect(row.expires_at.getTime()).toBeGreaterThan(Date.now());
    await adapter.upsert('s1', { accountId: '7', grantId: 'g1', uid: 'u1', foo: 'baz' }, 60);
    expect(await adapter.find('s1')).toMatchObject({ foo: 'baz' });
    expect(await adapter.find('missing')).toBeUndefined();
  });

  it('find ignores expired rows', async () => {
    await fresh();
    const adapter = new PgAdapter('Session');
    await adapter.upsert('s1', { uid: 'u1' }, 60);
    await db.query(`UPDATE oidc_payloads SET expires_at = now() - interval '1 second'`);
    expect(await adapter.find('s1')).toBeUndefined();
    expect(await adapter.findByUid('u1')).toBeUndefined();
    expect(await purgeExpiredOidcPayloads()).toBe(1);
  });

  it('keeps rows without expiry', async () => {
    await fresh();
    const adapter = new PgAdapter('Session');
    await adapter.upsert('s1', { a: 1 });
    expect(await adapter.find('s1')).toMatchObject({ a: 1 });
    expect(await purgeExpiredOidcPayloads()).toBe(0);
  });

  it('consume sets consumed_at and find returns consumed: true', async () => {
    await fresh();
    const adapter = new PgAdapter('AuthorizationCode');
    await adapter.upsert('c1', { grantId: 'g1' }, 60);
    expect((await adapter.find('c1'))?.consumed).toBeUndefined();
    await adapter.consume('c1');
    const found = await adapter.find('c1');
    expect(found?.consumed).toBeTypeOf('number');
    expect(Math.abs((found!.consumed as number) - Date.now() / 1000)).toBeLessThan(10);
    const row = (await db.query(`SELECT consumed_at FROM oidc_payloads WHERE id = 'c1'`)).rows[0];
    expect(row.consumed_at).not.toBeNull();
  });

  it('destroy removes one payload', async () => {
    await fresh();
    const adapter = new PgAdapter('Session');
    await adapter.upsert('s1', {}, 60);
    await adapter.destroy('s1');
    expect(await adapter.find('s1')).toBeUndefined();
  });

  it('revokeByGrantId deletes every model of that grant', async () => {
    await fresh();
    await new PgAdapter('AccessToken').upsert('a1', { grantId: 'g1' }, 60);
    await new PgAdapter('RefreshToken').upsert('r1', { grantId: 'g1' }, 60);
    await new PgAdapter('RefreshToken').upsert('r2', { grantId: 'g2' }, 60);
    await new PgAdapter('Session').revokeByGrantId('g1');
    const { rows } = await db.query(`SELECT id FROM oidc_payloads`);
    expect(rows.map(r => r.id)).toEqual(['r2']);
  });

  it('revokeOidcForAccount deletes only that account', async () => {
    await fresh();
    await new PgAdapter('Session').upsert('s1', { accountId: '1' }, 60);
    await new PgAdapter('Session').upsert('s2', { accountId: '2' }, 60);
    await revokeOidcForAccount(1);
    const { rows } = await db.query(`SELECT id FROM oidc_payloads`);
    expect(rows.map(r => r.id)).toEqual(['s2']);
  });

  it('revokeOidcForAccount also deletes pending interactions and sessions that hold the account in the payload', async () => {
    await fresh();
    await new PgAdapter('Interaction').upsert('i1', { uid: 'u1', session: { accountId: '1' } }, 60);
    await new PgAdapter('Interaction').upsert('i2', { uid: 'u2', result: { login: { accountId: '1' } } }, 60);
    await new PgAdapter('Interaction').upsert('i3', { uid: 'u3', session: { accountId: '2' } }, 60);
    await new PgAdapter('Interaction').upsert('i4', { uid: 'u4' }, 60);
    await revokeOidcForAccount(1);
    const { rows } = await db.query(`SELECT id FROM oidc_payloads ORDER BY id`);
    expect(rows.map(r => r.id)).toEqual(['i3', 'i4']);
  });

  it('upsert keeps consumed_at: a used token stays used', async () => {
    await fresh();
    const adapter = new PgAdapter('AuthorizationCode');
    await adapter.upsert('c9', { foo: 1 }, 60);
    await adapter.consume('c9');
    await adapter.upsert('c9', { foo: 2 }, 60);
    expect(await adapter.find('c9')).toMatchObject({ foo: 2, consumed: expect.any(Number) });
  });

  it('revokeOidcForClient deletes only that client', async () => {
    await fresh();
    await new PgAdapter('AccessToken').upsert('a1', { clientId: 'hub-1' }, 60);
    await new PgAdapter('AccessToken').upsert('a2', { clientId: 'hub-2' }, 60);
    await revokeOidcForClient('hub-1');
    const { rows } = await db.query(`SELECT id FROM oidc_payloads`);
    expect(rows.map(r => r.id)).toEqual(['a2']);
  });

  it('Client find returns the active client with the decrypted secret', async () => {
    await fresh();
    const repo = new OidcClientRepository();
    expect(await repo.hasActive()).toBe(false);
    await repo.insert(newClient());
    expect(await repo.hasActive()).toBe(true);
    const stored = (await db.query(`SELECT client_secret_enc FROM oidc_clients`)).rows[0].client_secret_enc;
    expect(stored).not.toContain('plain-secret');
    expect(await new PgAdapter('Client').find('hub-1')).toEqual({
      client_id: 'hub-1',
      client_secret: 'plain-secret',
      redirect_uris: ['https://hub.example.com/cb'],
      post_logout_redirect_uris: ['https://hub.example.com/bye'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
    });
    expect(await new PgAdapter('Client').find('other')).toBeUndefined();
  });

  it('Client find returns undefined when disabled', async () => {
    await fresh();
    const repo = new OidcClientRepository();
    await repo.insert(newClient());
    expect(await repo.disableActive()).toBe('hub-1');
    expect(await repo.disableActive()).toBeNull();
    expect(await repo.findActive()).toBeNull();
    expect(await new PgAdapter('Client').find('hub-1')).toBeUndefined();
  });

  it('Client upsert throws', async () => {
    await expect(new PgAdapter('Client').upsert('x', {}, 1)).rejects.toThrow();
  });
});
