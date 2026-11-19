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
import { insertMember, insertUser } from '../../test/pgFixtures';
import { invalidateAccess } from '../../access/accessCache';
import { SettingsService } from '../../services/SettingsService';
import songsHubRoutes from '../songsHub.routes';
import { OidcClientRepository } from '../../oidc/OidcClientRepository';
import { resetOidcKeysCache } from '../../oidc/oidcKeys';
import { signToken, startOidcApp } from '../../oidc/__tests__/oidcTestKit';

const pg = new ThrowawayPostgres();
const HUB = 'https://cantari.exemplu.ro';
const CLIENT_SECRET = 'never-shown-secret';
let server: Server | null = null;
let db: Client;
let base = '';
let admin = { id: 0, token: '' };

async function userWith(email: string, permissions: string[]) {
  const memberId = await insertMember(db, 'Ana');
  const id = await insertUser(db, email, memberId);
  const roleId = (await db.query(
    `INSERT INTO roles (name, display_name) VALUES ($1, 'Rol exemplu') RETURNING id`, [`role_${email}`])).rows[0].id;
  await db.query(
    `INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE name = ANY($2)`, [roleId, permissions]);
  await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [id, roleId]);
  return { id, token: signToken(id, email) };
}

function connectHub(clientId: string) {
  return new OidcClientRepository().insert({
    clientId, clientSecret: CLIENT_SECRET, redirectUris: [`${HUB}/cb`], postLogoutRedirectUris: [],
    hubUrl: HUB, hubName: 'Cântări Exemplu', createdBy: admin.id,
  });
}

const link = (token = admin.token) =>
  fetch(`${base}/api/v1/songs-hub/link`, { headers: { Authorization: `Bearer ${token}` } });

describe.skipIf(!binDir)('GET /songs-hub/link', () => {
  beforeAll(async () => {
    process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    delete process.env.SONGS_HUB;
    await pg.start('091');
  }, 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    resetOidcKeysCache();
    invalidateAccess();
    const f = await pg.freshDb();
    db = f.db;
    holder.pool = f.pool;
    new SettingsService().invalidateCache();
    ({ server, base } = await startOidcApp((app) => app.use('/api/v1/songs-hub', songsHubRoutes)));
    const id = await insertUser(db, 'admin@example.com', null);
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'admin'`, [id]);
    admin = { id, token: signToken(id, 'admin@example.com') };
  });
  afterEach(async () => {
    delete process.env.FRONTEND_URL;
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server!.close(resolve));
    }
    server = null;
  });

  it('gives the hub login address with the encoded client id when a hub is connected', async () => {
    await connectHub('hub_a+b/c d');
    const member = await userWith('ana@example.com', ['view_songs']);
    for (const token of [admin.token, member.token]) {
      const res = await link(token);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({ success: true, data: { connected: true, url: `${HUB}/login?client=hub_a%2Bb%2Fc%20d` } });
      expect(JSON.stringify(body)).not.toContain(CLIENT_SECRET);
    }
  });

  it('says whether the user may connect a hub when none is connected', async () => {
    const member = await userWith('ana@example.com', ['view_songs']);
    expect(await (await link()).json()).toEqual({ success: true, data: { connected: false, canConnect: true } });
    expect(await (await link(member.token)).json()).toEqual({ success: true, data: { connected: false, canConnect: false } });
  });

  it('lets only administrators connect, as the hub settings routes do, whatever permissions others hold', async () => {
    const manager = await userWith('ion@example.com', ['view_songs', 'manage_songs', 'manage_song_categories', 'manage_settings']);
    expect((await (await link(manager.token)).json()).data).toEqual({ connected: false, canConnect: false });
    expect((await fetch(`${base}/api/v1/songs-hub`, { headers: { Authorization: `Bearer ${manager.token}` } })).status).toBe(403);
  });

  it('refuses a user without view_songs and an anonymous caller', async () => {
    const other = await userWith('dan@example.com', ['view_members']);
    expect((await link(other.token)).status).toBe(403);
    expect((await fetch(`${base}/api/v1/songs-hub/link`)).status).toBe(401);
  });

  it('answers 404 when the songs module is off', async () => {
    await connectHub('hub_1');
    await new SettingsService().updateSettings({ disabled_modules: '["songs"]' }, admin.id);
    expect((await link()).status).toBe(404);
    const member = await userWith('ana@example.com', ['view_songs']);
    expect((await link(member.token)).status).toBe(404);
  });

  it('keeps the hub settings routes working without SONGS_HUB', async () => {
    expect(process.env.SONGS_HUB).toBeUndefined();
    const res = await fetch(`${base}/api/v1/songs-hub`, { headers: { Authorization: `Bearer ${admin.token}` } });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ connected: false });
  });
});
