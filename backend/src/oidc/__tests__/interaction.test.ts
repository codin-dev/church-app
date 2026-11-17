import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { createHash, randomBytes } from 'crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertUser } from '../../test/pgFixtures';
import { config } from '../../config/env';
import { errorHandler } from '../../middleware/errorHandler';
import { mountOidc } from '../mountOidc';
import { OidcClientRepository } from '../OidcClientRepository';
import { resetOidcKeysCache } from '../oidcKeys';

const EXPIRED = 'Cererea de conectare a expirat. Deschide din nou biblioteca de cântări.';
const REDIRECT_URI = 'https://cantari.exemplu.ro/cb';

const pg = new ThrowawayPostgres();
let server: Server | null = null;
let db: Client;
let base = '';

/** A tiny cookie jar: keeps the last value of every cookie the server set, whatever its path */
class Jar {
  readonly cookies = new Map<string, { value: string; path: string }>();
  take(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const [name, value] = pair.split('=');
      const path = attrs.map((a) => a.trim()).find((a) => a.toLowerCase().startsWith('path='))?.slice(5) ?? '/';
      this.cookies.set(name.trim(), { value, path });
    }
  }
  header(): string {
    return [...this.cookies].map(([name, { value }]) => `${name}=${value}`).join('; ');
  }
}

async function start() {
  const app = express();
  app.use(helmet());
  app.use(cors());
  mountOidc(app);
  app.use(express.json());
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  process.env.FRONTEND_URL = base;
}

async function fresh() {
  resetOidcKeysCache();
  const f = await pg.freshDb();
  db = f.db;
  holder.pool = f.pool;
  await new OidcClientRepository().insert({
    clientId: 'hub-1', clientSecret: 'plain-secret', redirectUris: [REDIRECT_URI], postLogoutRedirectUris: [],
    hubUrl: 'https://cantari.exemplu.ro', hubName: 'Cântări', createdBy: null,
  });
  await start();
}

/** Starts an authorization request and returns the interaction uid, with its cookies in the jar */
async function beginLogin(jar: Jar, extra: Record<string, string> = {}): Promise<string> {
  const verifier = randomBytes(32).toString('base64url');
  const params = new URLSearchParams({
    client_id: 'hub-1', response_type: 'code', scope: 'openid profile songs', redirect_uri: REDIRECT_URI,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    ...extra,
  });
  const res = await fetch(`${base}/api/v1/oidc/auth?${params}`, { redirect: 'manual' });
  expect(res.status).toBe(303);
  jar.take(res);
  const match = /\/api\/v1\/oidc\/interaction\/([^/?]+)$/.exec(res.headers.get('location') ?? '');
  expect(match).not.toBeNull();
  return match![1];
}

function post(path: string, jar: Jar | null, token?: string) {
  const headers: Record<string, string> = {};
  if (jar) headers.Cookie = jar.header();
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${base}${path}`, { method: 'POST', headers, redirect: 'manual' });
}

async function tokenFor(email: string): Promise<{ id: number; token: string }> {
  const id = await insertUser(db, email, null);
  return { id, token: jwt.sign({ userId: id, email, roles: [], permissions: [] }, config.jwt.secret) };
}

describe.skipIf(!binDir)('OIDC interaction endpoints', () => {
  beforeAll(() => {
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    return pg.start('089');
  }, 120000);
  afterAll(() => pg.stop());
  afterEach(async () => {
    delete process.env.FRONTEND_URL;
    if (server) await new Promise((resolve) => server!.close(resolve));
    server = null;
  });

  it('maps a missing interaction to 410 with the Romanian message', async () => {
    await fresh();
    const { token } = await tokenFor('ana@example.com');
    const confirm = await post('/api/v1/oidc/interaction/nope/confirm', null, token);
    expect(confirm.status).toBe(410);
    expect(await confirm.json()).toEqual({ error: EXPIRED });
    const abort = await post('/api/v1/oidc/interaction/nope/abort', null);
    expect(abort.status).toBe(410);
    expect(await abort.json()).toEqual({ error: EXPIRED });
  });

  it('sends the browser to the continue page', async () => {
    await fresh();
    const res = await fetch(`${base}/api/v1/oidc/interaction/abc123`, { redirect: 'manual' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${base}/oidc/continue/abc123`);
  });

  it('answers 401 to a confirm without a bearer token', async () => {
    await fresh();
    const jar = new Jar();
    const uid = await beginLogin(jar);
    expect((await post(`/api/v1/oidc/interaction/${uid}/confirm`, jar)).status).toBe(401);
  });

  it('scopes the interaction cookie to the interaction path, which covers confirm', async () => {
    await fresh();
    const jar = new Jar();
    const uid = await beginLogin(jar);
    expect(jar.cookies.get('_interaction')?.path).toBe(`/api/v1/oidc/interaction/${uid}`);
    expect(`/api/v1/oidc/interaction/${uid}/confirm`.startsWith(`${jar.cookies.get('_interaction')!.path}/`)).toBe(true);
  });

  it('refuses a uid that is not the one of the interaction cookie', async () => {
    await fresh();
    const jar = new Jar();
    await beginLogin(jar);
    const { token } = await tokenFor('ana@example.com');
    const res = await post('/api/v1/oidc/interaction/other-uid/confirm', jar, token);
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: EXPIRED });
  });

  it('confirms once, then answers 410 to a second confirm', async () => {
    await fresh();
    const jar = new Jar();
    const uid = await beginLogin(jar);
    const { token } = await tokenFor('ana@example.com');
    const first = await post(`/api/v1/oidc/interaction/${uid}/confirm`, jar, token);
    expect(first.status).toBe(200);
    expect((await first.json()).redirectTo).toBe(`${base}/api/v1/oidc/auth/${uid}`);
    const second = await post(`/api/v1/oidc/interaction/${uid}/confirm`, jar, token);
    expect(second.status).toBe(410);
    expect(await second.json()).toEqual({ error: EXPIRED });
  });

  it('returns to the hub with a code, without a consent step, also for offline_access', async () => {
    await fresh();
    const jar = new Jar();
    const uid = await beginLogin(jar, { scope: 'openid profile songs offline_access', prompt: 'consent' });
    const { token } = await tokenFor('ana@example.com');
    const { redirectTo } = await (await post(`/api/v1/oidc/interaction/${uid}/confirm`, jar, token)).json();
    const resumed = await fetch(redirectTo, { headers: { Cookie: jar.header() }, redirect: 'manual' });
    expect(resumed.status).toBe(303);
    const location = new URL(resumed.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(REDIRECT_URI);
    expect(location.searchParams.get('code')).toBeTruthy();
  });

  it('aborts with access_denied and the Romanian description', async () => {
    await fresh();
    const jar = new Jar();
    const uid = await beginLogin(jar);
    const res = await post(`/api/v1/oidc/interaction/${uid}/abort`, jar);
    expect(res.status).toBe(200);
    const resumed = await fetch((await res.json()).redirectTo, { headers: { Cookie: jar.header() }, redirect: 'manual' });
    const location = new URL(resumed.headers.get('location')!);
    expect(location.searchParams.get('error')).toBe('access_denied');
    expect(location.searchParams.get('error_description')).toBe('Conectarea a fost anulată.');
  });
});
