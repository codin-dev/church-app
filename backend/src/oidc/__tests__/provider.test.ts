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
import { mountOidc } from '../mountOidc';
import { OidcClientRepository } from '../OidcClientRepository';
import { resetOidcKeysCache } from '../oidcKeys';

const pg = new ThrowawayPostgres();
let server: Server | null = null;

/** The same order as index.ts: helmet, cors, the provider, then the body parsers */
function buildApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors());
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
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    return pg.start('089');
  }, 120000);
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
});
