import type { Server } from 'http';
import type { AddressInfo } from 'net';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { setSavedDomain } from '../../config/publicUrl';
import { restorePrefix } from '../../middleware/restorePrefix';
import { mountOidc, oidcLimitFor } from '../mountOidc';
import { OidcClientRepository } from '../OidcClientRepository';
import { resetOidcKeysCache } from '../oidcKeys';

const pg = new ThrowawayPostgres();
let server: Server | null = null;

/** The same order as index.ts: helmet, cors, restorePrefix, the provider, then the body parsers */
function buildApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors());
  app.use(restorePrefix('/api/v1', { warn: () => undefined }));
  mountOidc(app);
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.post('/api/v1/echo', (req, res) => {
    res.json({ received: req.body });
  });
  return app;
}

async function start(): Promise<string> {
  const app = buildApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

async function fresh() {
  resetOidcKeysCache();
  holder.pool = (await pg.freshDb()).pool;
}

async function connectHub() {
  await new OidcClientRepository().insert({
    clientId: 'hub-1',
    clientSecret: 'plain-secret',
    redirectUris: ['https://cantari.exemplu.ro/cb'],
    postLogoutRedirectUris: [],
    hubUrl: 'https://cantari.exemplu.ro',
    hubName: 'Cântări',
    createdBy: null,
  });
}

describe.skipIf(!binDir)('OIDC provider mounting', () => {
  beforeAll(() => {
    vi.stubEnv('OIDC_ISSUER', undefined);
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    // The provider needs no flag: SONGS_HUB is gone, only a connected hub turns it on
    delete process.env.SONGS_HUB;
    return pg.start('091');
  }, 120000);
  afterAll(() => { vi.unstubAllEnvs(); });
  afterAll(() => pg.stop());
  afterEach(async () => {
    setSavedDomain(null);
    if (server) await new Promise((resolve) => server!.close(resolve));
    server = null;
  });

  it('answers 404 on discovery while no client is connected', async () => {
    await fresh();
    setSavedDomain('biserica.exemplu.ro');
    const base = await start();
    const res = await fetch(`${base}/api/v1/oidc/.well-known/openid-configuration`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('rejects a malformed forwarded host before serving OIDC discovery', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const res = await fetch(`${base}/api/v1/oidc/.well-known/openid-configuration`, {
      headers: { 'X-Forwarded-Host': 'biserica.exemplu.ro:invalid' },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Adresa serverului este invalidă.' });
  });

  it('answers 404 everywhere while no hub is connected', async () => {
    await fresh();
    const base = await start();
    for (const path of ['/.well-known/openid-configuration', '/jwks', '/auth', '/interaction/abc']) {
      const res = await fetch(`${base}/api/v1/oidc${path}`, { redirect: 'manual' });
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'not_found' });
    }
  });

  it('serves discovery with the issuer from the public URL once a client exists', async () => {
    await fresh();
    setSavedDomain('biserica.exemplu.ro');
    await connectHub();
    const base = await start();
    const res = await fetch(`${base}/api/v1/oidc/.well-known/openid-configuration`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.issuer).toBe('https://biserica.exemplu.ro/api/v1/oidc');
    expect(body.scopes_supported).toEqual(expect.arrayContaining(['openid', 'profile', 'songs', 'offline_access']));
    expect(body.code_challenge_methods_supported).toEqual(['S256']);
    expect(body.response_types_supported).toEqual(['code']);
  });

  it('rebuilds the provider when the saved domain changes', async () => {
    await fresh();
    setSavedDomain('biserica.exemplu.ro');
    await connectHub();
    const base = await start();
    const url = `${base}/api/v1/oidc/.well-known/openid-configuration`;
    expect((await (await fetch(url)).json()).issuer).toBe('https://biserica.exemplu.ro/api/v1/oidc');
    setSavedDomain('alta.exemplu.ro');
    expect((await (await fetch(url)).json()).issuer).toBe('https://alta.exemplu.ro/api/v1/oidc');
  });

  it('builds its URLs under /api/v1/oidc when the proxy stripped the prefix', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const res = await fetch(`${base}/oidc/.well-known/openid-configuration`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.token_endpoint).toBe(`${base}/api/v1/oidc/token`);
    expect(body.authorization_endpoint).toBe(`${base}/api/v1/oidc/auth`);
  });

  it('still parses JSON on other routes', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const res = await fetch(`${base}/api/v1/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hello: 'lume' }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: { hello: 'lume' } });
  });

  it('serves no logout endpoint: the hub logs out on its own', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const discovery = await (await fetch(`${base}/api/v1/oidc/.well-known/openid-configuration`)).json();
    expect(discovery).not.toHaveProperty('end_session_endpoint');
    const res = await fetch(`${base}/api/v1/oidc/session/end`, { redirect: 'manual' });
    expect(res.status).toBe(404);
  });

  it('shows its errors on a Romanian page without scripts', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const res = await fetch(`${base}/api/v1/oidc/auth?client_id=unknown&response_type=code&scope=openid`, { redirect: 'manual' });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
    const html = await res.text();
    expect(html).toContain('<title>Conectarea nu a reușit</title>');
    expect(html).toContain('Deschide din nou biblioteca de cântări și încearcă încă o dată.');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain('invalid_client');
  });

  it('does not cut off the token endpoint at 61 requests a minute', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      const res = await fetch(`${base}/api/v1/oidc/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=nope',
      });
      statuses.push(res.status);
    }
    expect(statuses).not.toContain(429);
  });

  it('counts confirmation attempts before authentication against the browser limit', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const confirm = () => fetch(`${base}/api/v1/oidc/interaction/example/confirm`, { method: 'POST' });
    for (let i = 0; i < 60; i++) expect((await confirm()).status).toBe(401);
    expect((await confirm()).status).toBe(429);
  });

  it('cuts off the authorization endpoint after 60 requests a minute', async () => {
    await fresh();
    await connectHub();
    const base = await start();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      statuses.push((await fetch(`${base}/api/v1/oidc/auth?client_id=hub-1`, { redirect: 'manual' })).status);
    }
    expect(statuses.slice(0, 60)).not.toContain(429);
    expect(statuses[60]).toBe(429);
  });
});

describe('oidcLimitFor', () => {
  it('gives server-to-server endpoints the high limit and everything else the browser limit', () => {
    for (const path of ['/token', '/token/revocation', '/jwks', '/.well-known/openid-configuration', '/me']) {
      expect(oidcLimitFor(path)).toBe('server');
    }
    for (const path of ['/auth', '/auth/abc', '/session/end', '/interaction/abc/confirm', '/token/other', '/unknown']) {
      expect(oidcLimitFor(path)).toBe('browser');
    }
  });
});
