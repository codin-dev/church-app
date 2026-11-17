import type { Server } from 'http';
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
import { insertMember, insertUser } from '../../test/pgFixtures';
import { CLIENT_ID, CLIENT_SECRET, Jar, REDIRECT_URI, insertTestHub, postTo, signToken, startOidcApp } from './oidcTestKit';
import { resetOidcKeysCache } from '../oidcKeys';
import { findOidcAccount } from '../accounts';
import { AuthService } from '../../services/AuthService';

type OpenId = typeof import('openid-client');

const pg = new ThrowawayPostgres();
let server: Server | null = null;
let db: Client;
let base = '';
let oc: OpenId;

async function fresh() {
  resetOidcKeysCache();
  const f = await pg.freshDb();
  db = f.db;
  holder.pool = f.pool;
  await insertTestHub();
  ({ server, base } = await startOidcApp());
}

/** The hub: openid-client discovers the provider; plain http is allowed only because the test listens on 127.0.0.1 */
async function hubConfig(clientId = CLIENT_ID) {
  return oc.discovery(
    new URL(`${base}/api/v1/oidc`), clientId, undefined, oc.ClientSecretBasic(CLIENT_SECRET),
    { execute: [oc.allowInsecureRequests] },
  );
}

/** A member named Ana Exemplu whose role grants view_songs */
async function songsUser(email = 'ana@example.com') {
  const memberId = await insertMember(db, 'Ana');
  const id = await insertUser(db, email, memberId);
  const roleId = (await db.query(`INSERT INTO roles (name, display_name) VALUES ('songs_viewer', 'Songs viewer') RETURNING id`)).rows[0].id;
  await db.query(
    `INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE name = 'view_songs'`, [roleId]);
  await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [id, roleId]);
  return { id, token: signToken(id, email) };
}

/** Runs the browser part: authorization request, confirm with the bearer token, resume; returns the callback URL the hub gets */
async function loginInBrowser(authUrl: URL, token: string): Promise<URL> {
  const jar = new Jar();
  const auth = await fetch(authUrl, { redirect: 'manual' });
  expect(auth.status).toBe(303);
  jar.take(auth);
  const uid = /\/interaction\/([^/?]+)$/.exec(auth.headers.get('location') ?? '')![1];
  const confirm = await postTo(base, `/api/v1/oidc/interaction/${uid}/confirm`, jar, token);
  expect(confirm.status).toBe(200);
  const { redirectTo } = await confirm.json();
  const resumed = await fetch(redirectTo, { headers: { Cookie: jar.header(redirectTo) }, redirect: 'manual' });
  expect(resumed.status).toBe(303);
  return new URL(resumed.headers.get('location')!);
}

/** The whole hub side of a login, with openid-client; `offline` asks for a refresh token */
async function hubLogin(token: string, offline = false) {
  const config = await hubConfig();
  const verifier = oc.randomPKCECodeVerifier();
  const state = oc.randomState();
  const authUrl = oc.buildAuthorizationUrl(config, {
    redirect_uri: REDIRECT_URI,
    scope: offline ? 'openid profile songs offline_access' : 'openid profile songs',
    ...(offline ? { prompt: 'consent' } : {}),
    code_challenge: await oc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
  });
  const callback = await loginInBrowser(authUrl, token);
  const tokens = await oc.authorizationCodeGrant(config, callback, { pkceCodeVerifier: verifier, expectedState: state });
  return { config, tokens };
}

/** Raw authorization request without the browser steps */
function rawAuth(params: Record<string, string>) {
  return fetch(`${base}/api/v1/oidc/auth?${new URLSearchParams(params)}`, { redirect: 'manual' });
}

const goodParams = {
  client_id: CLIENT_ID, response_type: 'code', scope: 'openid profile songs', redirect_uri: REDIRECT_URI,
  code_challenge: 'x'.repeat(43), code_challenge_method: 'S256',
};

describe.skipIf(!binDir)('OIDC authorization code flow', () => {
  beforeAll(async () => {
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    process.env.SONGS_HUB = 'on';
    oc = await import('openid-client');
    await pg.start('090');
  }, 120000);
  afterAll(() => {
    delete process.env.SONGS_HUB;
    return pg.stop();
  });
  afterEach(async () => {
    delete process.env.FRONTEND_URL;
    if (server) await new Promise((resolve) => server!.close(resolve));
    server = null;
  });

  it('logs in and returns sub, name and songs', async () => {
    await fresh();
    const user = await songsUser();
    const { tokens } = await hubLogin(user.token);
    const claims = tokens.claims()!;
    expect(claims.sub).toBe(String(user.id));
    expect(claims.name).toBe('Ana Exemplu');
    expect(claims.songs).toEqual(['view_songs']);
    expect(claims).not.toHaveProperty('email');
    expect(tokens.refresh_token).toBeUndefined();
  });

  it('refreshes the tokens and rotates the refresh token', async () => {
    await fresh();
    const user = await songsUser();
    const { config, tokens } = await hubLogin(user.token, true);
    expect(tokens.refresh_token).toBeTruthy();
    const refreshed = await oc.refreshTokenGrant(config, tokens.refresh_token!);
    expect(refreshed.access_token).toBeTruthy();
    expect(refreshed.refresh_token).toBeTruthy();
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
    expect(refreshed.claims()!.sub).toBe(String(user.id));
    expect(refreshed.claims()!.songs).toEqual(['view_songs']);
    // The old refresh token is spent
    await expect(oc.refreshTokenGrant(config, tokens.refresh_token!)).rejects.toMatchObject({ error: 'invalid_grant' });
  });

  it('refuses a refresh after the user is deactivated', async () => {
    await fresh();
    const user = await songsUser();
    const { config, tokens } = await hubLogin(user.token, true);
    await db.query('UPDATE users SET is_active = false WHERE id = $1', [user.id]);
    await expect(oc.refreshTokenGrant(config, tokens.refresh_token!)).rejects.toMatchObject({ error: 'invalid_grant' });
  });

  it('refuses an account activated online that still waits for approval', async () => {
    await fresh();
    const user = await songsUser();
    expect(await findOidcAccount(String(user.id))).toBeDefined();
    // What AccountClaimService writes for an online activation, before the secretary approves it
    await db.query(`UPDATE users SET is_active = false, approval_status = 'pending' WHERE id = $1`, [user.id]);
    expect(await findOidcAccount(String(user.id))).toBeUndefined();
    expect(await findOidcAccount(String(user.id), Math.floor(Date.now() / 1000))).toBeUndefined();
  });

  it('refuses a refresh after revokeAllUserTokens', async () => {
    await fresh();
    const user = await songsUser();
    const { config, tokens } = await hubLogin(user.token, true);
    await new AuthService().revokeAllUserTokens(user.id, 'test');
    await expect(oc.refreshTokenGrant(config, tokens.refresh_token!)).rejects.toMatchObject({ error: 'invalid_grant' });
  });

  it('refuses a request without PKCE', async () => {
    await fresh();
    const { code_challenge: _c, code_challenge_method: _m, ...noPkce } = goodParams;
    const res = await rawAuth(noPkce);
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(REDIRECT_URI);
    expect(location.searchParams.get('error')).toBe('invalid_request');
    expect(location.searchParams.get('code')).toBeNull();
  });

  it('refuses an unregistered redirect_uri without redirecting to it', async () => {
    await fresh();
    const res = await rawAuth({ ...goodParams, redirect_uri: 'https://evil.exemplu.ro/cb' });
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();
  });

  it('refuses an unknown client', async () => {
    await fresh();
    const res = await rawAuth({ ...goodParams, client_id: 'hub-unknown' });
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();
  });

  it('answers 410 to a second confirm of the same interaction', async () => {
    await fresh();
    const user = await songsUser();
    const jar = new Jar();
    const auth = await rawAuth(goodParams);
    jar.take(auth);
    const uid = /\/interaction\/([^/?]+)$/.exec(auth.headers.get('location') ?? '')![1];
    const path = `/api/v1/oidc/interaction/${uid}/confirm`;
    expect((await postTo(base, path, jar, user.token)).status).toBe(200);
    expect((await postTo(base, path, jar, user.token)).status).toBe(410);
  });

  it('answers 401 to a confirm without a bearer token', async () => {
    await fresh();
    const jar = new Jar();
    const auth = await rawAuth(goodParams);
    jar.take(auth);
    const uid = /\/interaction\/([^/?]+)$/.exec(auth.headers.get('location') ?? '')![1];
    expect((await postTo(base, `/api/v1/oidc/interaction/${uid}/confirm`, jar)).status).toBe(401);
  });
});
