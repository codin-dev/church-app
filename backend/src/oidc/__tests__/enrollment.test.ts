import type { Server } from 'http';
import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertUser } from '../../test/pgFixtures';
import { invalidateAccess } from '../../access/accessCache';
import { AppError } from '../../utils/errors';
import songsHubRoutes from '../../routes/songsHub.routes';
import { isBlockedAddress } from '../hubAddress';
import { connectHub, localHubsAllowed, parseEnrollmentCode, createHubClient } from '../enrollment';
import { OidcClientRepository } from '../OidcClientRepository';
import { resetOidcKeysCache } from '../oidcKeys';
import { signToken, startOidcApp } from './oidcTestKit';
import { FakeHub, json } from './fakeHub';

const INVALID = 'Codul de conectare nu este valid.';
const UNREACHABLE = 'Biblioteca de cântări nu a putut fi contactată. Încearcă din nou.';
const REFUSED = 'Biblioteca de cântări a refuzat codul. Cere un cod nou.';
const ALREADY = 'Biserica este deja conectată la o bibliotecă de cântări.';
const SECRET = 'Secret_code-0123456789';

describe('parseEnrollmentCode', () => {
  it('accepts native public addresses and rejects special-purpose ranges', () => {
    for (const address of ['93.184.216.34', '2606:4700:4700::1111']) expect(isBlockedAddress(address)).toBe(false);
    for (const address of [
      '192.0.2.1', '198.51.100.1', '203.0.113.1', '192.88.99.1', '0.0.0.0', '255.255.255.255',
      '::ffff:7f00:1', '::127.0.0.1', '64:ff9b::a00:1', 'fe80::1%lo0', '2001:db8::1', '3fff::1', 'ff02::1',
    ]) expect(isBlockedAddress(address), address).toBe(true);
  });

  it('refuses http, private addresses and a malformed path', () => {
    expect(parseEnrollmentCode(` https://cantari.exemplu.ro/e/${SECRET} `))
      .toEqual({ hubOrigin: 'https://cantari.exemplu.ro', secret: SECRET });
    for (const code of [
      `http://cantari.exemplu.ro/e/${SECRET}`,
      `https://ana:parola@cantari.exemplu.ro/e/${SECRET}`,
      `https://10.0.0.1/e/${SECRET}`, `https://127.0.0.1/e/${SECRET}`, `https://169.254.169.254/e/${SECRET}`,
      `https://192.168.1.10/e/${SECRET}`, `https://100.64.0.1/e/${SECRET}`, `https://[::1]/e/${SECRET}`,
      `https://[fe80::1]/e/${SECRET}`, `https://[fd00::1]/e/${SECRET}`, `https://[::ffff:127.0.0.1]/e/${SECRET}`,
      'https://cantari.exemplu.ro/e/short', `https://cantari.exemplu.ro/x/${SECRET}`,
      `https://cantari.exemplu.ro/e/${SECRET}/more`, `https://cantari.exemplu.ro/e/${SECRET}?a=1`,
      `https://cantari.exemplu.ro/e/${'a'.repeat(129)}`, `https://cantari.exemplu.ro/e/${SECRET}.x`, 'not a url', '',
    ]) expect(parseEnrollmentCode(code), code).toBeNull();
    expect(parseEnrollmentCode(`http://127.0.0.1:4000/e/${SECRET}`, { allowLocal: true }))
      .toEqual({ hubOrigin: 'http://127.0.0.1:4000', secret: SECRET });
  });

  it('allows local hubs only outside production and only when SONGS_HUB_ALLOW_LOCAL=1', () => {
    expect(localHubsAllowed({ NODE_ENV: 'development', SONGS_HUB_ALLOW_LOCAL: '1' })).toBe(true);
    expect(localHubsAllowed({ NODE_ENV: 'production', SONGS_HUB_ALLOW_LOCAL: '1' })).toBe(false);
    expect(localHubsAllowed({ NODE_ENV: 'development' })).toBe(false);
  });
});

const pg = new ThrowawayPostgres();
const hub = new FakeHub();
const clients = new OidcClientRepository();
let server: Server | null = null;
let db: Client;
let base = '';
let admin = { id: 0, token: '' };

async function fresh() {
  resetOidcKeysCache();
  invalidateAccess();
  const f = await pg.freshDb();
  db = f.db;
  holder.pool = f.pool;
  ({ server, base } = await startOidcApp((app) => app.use('/api/v1/songs-hub', songsHubRoutes)));
  const id = await insertUser(db, 'admin@example.com', null);
  await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'admin'`, [id]);
  admin = { id, token: signToken(id, 'admin@example.com') };
}

function api(method: string, path = '', body?: unknown, token = admin.token) {
  return fetch(`${base}/api/v1/songs-hub${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const connect = (code = hub.code()) => api('POST', '/connect', { code });
const clientCount = async () => Number((await db.query('SELECT count(*) FROM oidc_clients')).rows[0].count);

async function expectError(res: Response, status: number, message: string) {
  expect(res.status).toBe(status);
  expect((await res.json()).message).toBe(message);
}

describe.skipIf(!binDir)('connecting a songs hub', () => {
  beforeAll(async () => {
    vi.stubEnv('OIDC_ISSUER', undefined);
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    process.env.SONGS_HUB_ALLOW_LOCAL = '1';
    await hub.start();
    return pg.start('091');
  }, 120000);
  afterAll(() => { vi.unstubAllEnvs(); });
  afterAll(async () => {
    delete process.env.SONGS_HUB_ALLOW_LOCAL;
    await hub.stop();
    await pg.stop();
  });
  beforeEach(async () => {
    hub.calls = [];
    hub.handler = (_body, res) => json(res, 200, { hub_name: 'Cântări Exemplu' });
    await fresh();
  });
  afterEach(async () => {
    delete process.env.FRONTEND_URL;
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server!.close(resolve));
    }
    server = null;
  });

  it('connects and stores the client with an encrypted secret', async () => {
    const res = await connect();
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data).toMatchObject({ connected: true, hubName: 'Cântări Exemplu', hubUrl: hub.base });
    expect(new Date(data.connectedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);

    const [call] = hub.calls;
    expect(call).toMatchObject({ code: SECRET, issuer: `${base}/api/v1/oidc`, church_name: '' });
    expect(call.client_id).toMatch(/^hub_[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(call.client_secret, 'base64url')).toHaveLength(32);

    const row = (await db.query('SELECT client_id, client_secret_enc, hub_name, created_by FROM oidc_clients')).rows[0];
    expect(row).toMatchObject({ client_id: call.client_id, hub_name: 'Cântări Exemplu', created_by: admin.id });
    expect(row.client_secret_enc).not.toContain(call.client_secret);
    expect((await clients.findActive())!.clientSecret).toBe(call.client_secret);

    const status = await (await api('GET')).json();
    expect(status.data).toMatchObject({ connected: true, hubName: 'Cântări Exemplu', hubUrl: hub.base });
  });

  it('registers only the login redirect URI derived from the code\'s origin, and no post-logout one', async () => {
    hub.handler = (_body, res) => json(res, 200, {
      hub_name: 'Cântări Exemplu', redirect_uris: ['https://evil.example.com/cb'], post_logout_redirect_uris: ['https://evil.example.com/'],
    });
    expect((await connect()).status).toBe(200);
    const active = (await clients.findActive())!;
    expect(active.redirectUris).toEqual([`${hub.base}/auth/callback`]);
    expect(active.postLogoutRedirectUris).toEqual([]);
  });

  it('serves discovery to the hub during the enrollment call', async () => {
    let discovered: { issuer?: string } = {};
    hub.handler = async (body, res) => {
      expect(body.issuer).toBe(`${base}/api/v1/oidc`);
      const d = await fetch(`${base}/api/v1/oidc/.well-known/openid-configuration`, { redirect: 'error' });
      discovered = d.ok ? await d.json() : { issuer: `status ${d.status}` };
      json(res, 200, { hub_name: 'Cântări Exemplu' });
    };
    expect((await connect()).status).toBe(200);
    expect(discovered.issuer).toBe(`${base}/api/v1/oidc`);
  });

  it('fails with 502 when the hub times out or redirects, and stores nothing', async () => {
    hub.handler = () => { /* never answers */ };
    const slow = connectHub(hub.code(), admin.id, { allowLocal: true, timeoutMs: 300 });
    await expect(slow).rejects.toMatchObject({ statusCode: 502, message: UNREACHABLE });
    expect(await clientCount()).toBe(0);

    hub.handler = (_body, res) => { res.writeHead(302, { Location: 'https://cantari.exemplu.ro/' }); res.end(); };
    await expectError(await connect(), 502, UNREACHABLE);
    hub.handler = (_body, res) => json(res, 500, {});
    await expectError(await connect(), 502, UNREACHABLE);
    expect(await clientCount()).toBe(0);
    expect(Number((await db.query('SELECT count(*) FROM oidc_payloads')).rows[0].count)).toBe(0);
  });

  it('maps a 4xx from the hub to the refused-code message', async () => {
    hub.handler = (_body, res) => json(res, 410, { error: 'expired' });
    await expectError(await connect(), 400, REFUSED);
    expect(await clientCount()).toBe(0);
  });

  it('treats a missing, oversized or unreadable hub_name as a refused code', async () => {
    const answers: Array<(res: import('http').ServerResponse) => void> = [
      (res) => json(res, 200, { hub_name: 'x'.repeat(121) }),
      (res) => json(res, 200, { hub_name: '  ' }),
      (res) => json(res, 200, { hub_name: 7 }),
      (res) => { res.writeHead(200); res.end('not json'); },
      (res) => json(res, 200, { hub_name: 'Cântări', padding: 'x'.repeat(70 * 1024) }),
    ];
    for (const answer of answers) {
      hub.handler = (_body, res) => answer(res);
      await expectError(await connect(), 400, REFUSED);
    }
    expect(await clientCount()).toBe(0);
  });

  it('refuses an invalid code and a hostname that resolves to a private address', async () => {
    await expectError(await connect('https://cantari.exemplu.ro/e/short'), 400, INVALID);
    const clientSpy = vi.fn();
    for (const address of ['10.1.2.3', '::ffff:10.1.2.3', 'fd12::1', '64:ff9b::a00:1', '2002:7f00:1::1']) {
      const attempt = connectHub(`https://cantari.exemplu.ro/e/${SECRET}`, admin.id, {
        allowLocal: false,
        lookup: async () => [{ address: '93.184.216.34', family: 4 }, { address, family: address.includes(':') ? 6 : 4 }],
        createClient: clientSpy,
      });
      await expect(attempt).rejects.toMatchObject({ statusCode: 400, message: INVALID });
    }
    expect(clientSpy).not.toHaveBeenCalled();
    expect(await clientCount()).toBe(0);
  });

  it('passes only the first DNS snapshot to a single-origin client and preserves the Host header', async () => {
    const addresses = [{ address: '93.184.216.34', family: 4 }];
    const lookup = vi.fn().mockResolvedValueOnce(addresses).mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    // Use the fake hub as a local transport. The reserved .invalid hostname cannot resolve through system DNS.
    const host = `hub.invalid:${new URL(hub.base).port}`;
    const createClient = vi.fn(() => createHubClient(`http://${host}`, [{ address: '127.0.0.1', family: 4 }]));
    let receivedHost: string | undefined;
    hub.handler = (_body, res, req) => {
      receivedHost = req.headers.host;
      json(res, 200, { hub_name: 'Exemplu' });
    };
    await connectHub(`https://hub.example.com/e/${SECRET}`, admin.id, { allowLocal: false, lookup, createClient });
    expect(lookup).toHaveBeenCalledExactlyOnceWith('hub.example.com');
    expect(createClient).toHaveBeenCalledExactlyOnceWith('https://hub.example.com', addresses);
    expect(receivedHost).toBe(host);
    expect(hub.calls).toHaveLength(1);
  });

  it('refuses a second connection while one is active', async () => {
    expect((await connect()).status).toBe(200);
    await expectError(await connect(hub.code('Another_code_0123456789')), 409, ALREADY);
    expect(hub.calls).toHaveLength(1);
    expect(await clientCount()).toBe(1);
  });

  it('lets only one of two concurrent connections win, and keeps the winner', async () => {
    hub.handler = async (_body, res) => {
      await new Promise((r) => setTimeout(r, 100));
      json(res, 200, { hub_name: 'Cântări Exemplu' });
    };
    const results = await Promise.allSettled([
      connectHub(hub.code(), admin.id, { allowLocal: true }),
      connectHub(hub.code('Another_code_0123456789'), admin.id, { allowLocal: true }),
    ]);
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(AppError);
    expect(rejected[0].reason).toMatchObject({ statusCode: 409, message: ALREADY });
    expect(await clientCount()).toBe(1);
    expect((await clients.findActive())!.hubName).toBe('Cântări Exemplu');
  });

  it('disconnect disables the client and logs its users out of the hub', async () => {
    expect((await connect()).status).toBe(200);
    const clientId = hub.calls[0].client_id;
    await db.query(
      `INSERT INTO oidc_payloads (id, model, payload) VALUES ('s1', 'Session', $1), ('t1', 'AccessToken', $1)`,
      [JSON.stringify({ clientId })]);
    const res = await api('DELETE');
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ connected: false });
    expect((await db.query('SELECT disabled_at FROM oidc_clients')).rows[0].disabled_at).not.toBeNull();
    expect(Number((await db.query('SELECT count(*) FROM oidc_payloads')).rows[0].count)).toBe(0);
    expect((await (await api('GET')).json()).data).toEqual({ connected: false });
    expect((await fetch(`${base}/api/v1/oidc/.well-known/openid-configuration`)).status).toBe(404);
  });

  it('needs no SONGS_HUB flag: the settings routes are always there', async () => {
    delete process.env.SONGS_HUB;
    expect((await api('GET')).status).toBe(200);
    expect((await connect()).status).toBe(200);
    expect((await (await api('GET')).json()).data).toMatchObject({ connected: true });
  });

  it('answers 403 for a non-admin', async () => {
    const id = await insertUser(db, 'ana@example.com', null);
    const token = signToken(id, 'ana@example.com');
    expect((await api('GET', '', undefined, token)).status).toBe(403);
    expect((await api('POST', '/connect', { code: hub.code() }, token)).status).toBe(403);
    expect((await api('DELETE', '', undefined, token)).status).toBe(403);
    expect((await fetch(`${base}/api/v1/songs-hub`)).status).toBe(401);
    expect(hub.calls).toHaveLength(0);
  });
});
