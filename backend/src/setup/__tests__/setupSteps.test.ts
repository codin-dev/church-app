import type { AddressInfo } from 'net';
import type { Client } from 'pg';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

const failSync = vi.hoisted(() => ({ on: false }));
vi.mock('../../access/seniorPastorRole', async importOriginal => {
  const original = await importOriginal<typeof import('../../access/seniorPastorRole')>();
  return { ...original, syncSeniorPastorRole: async (...args: Parameters<typeof original.syncSeniorPastorRole>) => {
    const result = await original.syncSeniorPastorRole(...args);
    if (failSync.on) throw new Error('boom after the grant and the setting');
    return result;
  } };
});

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { requireSetupComplete } from '../../middleware/requireSetupComplete';
import { errorHandler } from '../../middleware/errorHandler';
import { createSetupRouter } from '../setup.routes';
import { invalidateAccess } from '../../access/accessCache';
import { SetupService } from '../SetupService';
import { SettingsService } from '../../services/SettingsService';
import { AuthService } from '../../services/AuthService';
import bcrypt from 'bcrypt';
import { StarterTemplateService } from '../../services/StarterTemplateService';
import { SetupLeaderService, LEADER_EXISTS_MESSAGE, LEADER_MUST_BE_MALE_MESSAGE, NO_LEADING_TYPE_MESSAGE } from '../SetupLeaderService';

const pg = new ThrowawayPostgres();
let db: Client;
let service: SetupService;
let server: ReturnType<typeof express.application.listen>;
let url: string;
let token: string;

async function boot(limiter?: express.RequestHandler): Promise<void> {
  invalidateAccess(); // user ids repeat across the fresh databases
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  service = new SetupService();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', requireSetupComplete(service));
  app.use('/api/v1/setup', createSetupRouter(service, limiter));
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const code = (await service.issueCode())!;
  const { accessToken } = await service.claimAdmin({ code, email: 'boss@example.test', password: 'correct horse battery' });
  token = accessToken;
}

const call = (method: string, path: string, body?: unknown, auth: string | null = token) =>
  fetch(`${url}/api/v1/setup${path}`, {
    method,
    // Connection: close, because each test boots a new server on a random port that can repeat an earlier one, and a pooled socket of the closed server then fails with "fetch failed"
    headers: { 'Connection': 'close', 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const leader = (extra: Record<string, unknown> = {}) =>
  call('POST', '/leader', { firstName: 'Ion', lastName: 'Popescu', gender: 'M', birthDate: '1980-05-17', isAdmin: false, ...extra });
const setting = async (key: string) => (await db.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [key])).rows[0]?.setting_value;
const setName = (name: string) => db.query(
  `INSERT INTO church_settings (setting_key, setting_value) VALUES ('church_name', $1)
   ON CONFLICT (setting_key) DO UPDATE SET setting_value = $1`, [name]);

describe.skipIf(!binDir)('setup steps, template, leader and completion', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  afterEach(() => { server?.close(); vi.restoreAllMocks(); });

  it('needs the administrator token, and the auth limiter is not on these routes', async () => {
    await boot();
    expect((await call('POST', '/template', { key: 'pentecostal' }, null)).status).toBe(401);
    // twenty calls in a row: more than the 10-request bucket of the auth limiter
    for (let i = 0; i < 20; i++) expect((await call('PUT', '/steps/appearance', { state: 'done' })).status).toBe(200);
  });

  it('records steps, refuses to skip the required ones and unknown ones', async () => {
    await boot();
    expect((await call('PUT', '/steps/email', { state: 'skipped' })).status).toBe(200);
    for (const step of ['admin', 'church', 'servants', 'documents']) {
      expect((await call('PUT', `/steps/${step}`, { state: 'skipped' })).status).toBe(400);
    }
    expect((await call('PUT', '/steps/nothing', { state: 'done' })).status).toBe(404);
    expect((await call('PUT', '/steps/church', { state: 'later' })).status).toBe(400);
    expect((await service.status()).steps).toMatchObject({ admin: 'done', email: 'skipped' });
  });

  it('applies a template in a transaction and invalidates the settings cache after commit', async () => {
    await boot();
    const settings = new SettingsService();
    expect((await settings.getSettings()).term_leader).toBeUndefined(); // now cached
    const res = await call('POST', '/template', { key: 'pentecostal' });
    expect(res.status).toBe(200);
    expect((await settings.getSettings()).term_leader).toBe('Pastor');
    expect((await db.query('SELECT template_key FROM setup_state')).rows[0].template_key).toBe('pentecostal');
    expect((await db.query(`SELECT 1 FROM servant_types WHERE name = 'Pastor' AND leads_church`)).rowCount).toBe(1);
  });

  it('a failing template leaves nothing behind', async () => {
    await boot();
    vi.spyOn(StarterTemplateService.prototype as unknown as { applyLetterTypes(): Promise<void> }, 'applyLetterTypes').mockRejectedValue(new Error('boom'));
    expect((await call('POST', '/template', { key: 'pentecostal' })).status).toBe(500);
    expect((await db.query(`SELECT 1 FROM servant_types WHERE name = 'Pastor'`)).rowCount).toBe(0);
    expect(await setting('term_leader')).toBeUndefined();
    expect((await db.query('SELECT template_key FROM setup_state')).rows[0].template_key).toBeNull();
    expect((await call('POST', '/template', { key: 'unknown' })).status).toBe(400);
  });

  it('choosing a second template keeps what the first added and records the new key', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    await call('POST', '/template', { key: 'evangelical' });
    expect((await db.query(`SELECT 1 FROM servant_types WHERE name = 'Pastor'`)).rowCount).toBe(1);
    expect(await setting('term_leader')).toBe('Pastor');
    expect((await db.query('SELECT template_key FROM setup_state')).rows[0].template_key).toBe('evangelical');
  });

  it('creates the leader member, gives the leading position and Pastor role and sets the senior pastor in one transaction', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const res = await leader({ isAdmin: true });
    expect(res.status).toBe(201);
    const { memberId } = (await res.json()).data;
    const member = (await db.query('SELECT * FROM members WHERE id = $1', [memberId])).rows[0];
    expect(member).toMatchObject({ church_position: 'Pastor', is_registered_member: true, full_name: 'Popescu Ion', gender: 'M' });
    expect(await setting('senior_pastor_member_id')).toBe(String(memberId));
    const roles = (await db.query(
      `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id WHERE u.email = 'boss@example.test'`
    )).rows.map(r => r.name);
    expect(roles).toEqual(expect.arrayContaining(['admin', 'pastor', 'senior_pastor']));
  });

  it('isAdmin links the admin\'s account and marks the role as self-assigned', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const { memberId } = (await (await leader({ isAdmin: true })).json()).data;
    const user = (await db.query(`SELECT id, member_id FROM users WHERE email = 'boss@example.test'`)).rows[0];
    expect(user.member_id).toBe(memberId);
    const grant = (await db.query(
      `SELECT ur.assigned_by FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.name = 'pastor' AND ur.user_id = $1`, [user.id]
    )).rows[0];
    expect(grant.assigned_by).toBe(user.id); // what the confidential overview shows as self-assigned
    expect((await db.query(
      `SELECT 1 FROM access_audit_log a JOIN roles r ON r.id = a.target_role_id
       WHERE r.name = 'pastor' AND a.action = 'role_assigned' AND a.actor_user_id = $1`, [user.id])).rowCount).toBe(1);
  });

  it('without isAdmin the leader has no account and nobody gets the Pastor role yet', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    expect((await leader()).status).toBe(201);
    expect((await db.query(`SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.name = 'pastor'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT member_id FROM users WHERE email = 'boss@example.test'`)).rows[0].member_id).toBeNull();
  });

  it('a leader on a requires_male type must be male', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const res = await leader({ gender: 'F' });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(LEADER_MUST_BE_MALE_MESSAGE);
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(0);
  });

  it('the leader step is refused when the template has no leading type', async () => {
    await boot();
    await call('POST', '/template', { key: 'empty' });
    await db.query('UPDATE servant_types SET leads_church = false');
    const res = await leader();
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(NO_LEADING_TYPE_MESSAGE);
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(0);
  });

  it('a second leader call is refused once a Pastor exists', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    expect((await leader({ isAdmin: true })).status).toBe(201);
    const again = await leader({ firstName: 'Alt', isAdmin: true });
    expect(again.status).toBe(409);
    expect(await again.text()).toContain(LEADER_EXISTS_MESSAGE);
    expect((await leader()).status).toBe(409);
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(1);
  });

  it('refuses array and malformed values in the body', async () => {
    await boot();
    expect((await call('PUT', '/steps/church', { state: ['skipped'] })).status).toBe(400);
    expect((await service.status()).steps.church).toBeUndefined();
    expect((await call('POST', '/template', { key: ['empty'] })).status).toBe(400);
    expect((await leader({ gender: ['M'] })).status).toBe(400);
    expect((await leader({ birthDate: '1980-5-1' })).status).toBe(400);
    expect((await leader({ birthDate: 19800517 })).status).toBe(400);
    expect((await leader({ birthDate: '2999-01-01' })).status).toBe(400);
    expect((await leader({ firstName: ['Ion'] })).status).toBe(400);
  });

  it('does not put the auth limiter on the wizard routes', async () => {
    let hits = 0;
    await boot((_req, _res, next) => { hits++; next(); });
    await call('PUT', '/steps/email', { state: 'done' });
    await call('POST', '/template', { key: 'pentecostal' });
    await leader();
    await call('POST', '/legal-acknowledgement');
    await call('POST', '/complete');
    expect(hits).toBe(0);
  });

  it('answers 401 without a token and 403 for a user who is not an administrator, on all five routes', async () => {
    await boot();
    await db.query(`INSERT INTO users (email, password, is_active) VALUES ('m@example.test', $1, true)`, [await bcrypt.hash('correct horse battery', 4)]);
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u, roles r WHERE u.email = 'm@example.test' AND r.name = 'member'`);
    const member = (await new AuthService().login('m@example.test', 'correct horse battery')).accessToken;
    const routes: Array<[string, string, unknown]> = [
      ['PUT', '/steps/email', { state: 'done' }], ['POST', '/template', { key: 'empty' }],
      ['POST', '/leader', { firstName: 'Ion', lastName: 'Popescu', gender: 'M', birthDate: '1980-05-17', isAdmin: false }],
      ['POST', '/legal-acknowledgement', {}], ['POST', '/complete', {}],
    ];
    for (const [method, path, body] of routes) {
      expect((await call(method, path, body, null)).status, `${path} without token`).toBe(401);
      expect((await call(method, path, body, member)).status, `${path} as member`).toBe(403);
    }
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(0);
  });

  it('a leader without isAdmin followed by a second leader call is refused', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    expect((await leader()).status).toBe(201);
    expect((await leader({ firstName: 'Alt' })).status).toBe(409);
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(1);
  });

  it('a failure after the grant and the setting are written leaves no member, link, role or audit row', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const count = async (table: string) => (await db.query(`SELECT COUNT(*)::int AS n FROM ${table}`)).rows[0].n;
    const before = { access: await count('access_audit_log'), audit: await count('audit_log'), roles: await count('user_roles') };
    failSync.on = true;
    try {
      expect((await leader({ isAdmin: true })).status).toBe(500);
    } finally { failSync.on = false; }
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(0);
    expect((await db.query(`SELECT member_id FROM users WHERE email = 'boss@example.test'`)).rows[0].member_id).toBeNull();
    expect(await setting('senior_pastor_member_id')).toBeUndefined();
    expect({ access: await count('access_audit_log'), audit: await count('audit_log'), roles: await count('user_roles') }).toEqual(before);
  });

  it('the member audit row names the administrator as the actor', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const { memberId } = (await (await leader({ isAdmin: true })).json()).data;
    const adminId = (await db.query(`SELECT id FROM users WHERE email = 'boss@example.test'`)).rows[0].id;
    const rows = (await db.query(`SELECT actor_user_id, source FROM audit_log WHERE entity_type = 'member' AND entity_id = $1`, [memberId])).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(r => r.actor_user_id === adminId && r.source === 'church_servants')).toBe(true);
  });

  it('a grant that does not happen with isAdmin throws and leaves nothing behind', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const adminId = (await db.query(`SELECT id FROM users WHERE email = 'boss@example.test'`)).rows[0].id;
    // an actor who already counts as a Pastor cannot give themselves the role again
    const actor = { id: adminId, roles: ['admin', 'pastor'], isAdmin: true };
    await expect(new SetupLeaderService().createLeader(
      { firstName: 'Ion', lastName: 'Popescu', gender: 'M', birthDate: '1980-05-17', isAdmin: true }, actor
    )).rejects.toThrow(LEADER_EXISTS_MESSAGE);
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(0);
    expect((await db.query(`SELECT member_id FROM users WHERE id = $1`, [adminId])).rows[0].member_id).toBeNull();
  });

  it('two leader calls at the same time: exactly one succeeds', async () => {
    await boot();
    await call('POST', '/template', { key: 'pentecostal' });
    const results = await Promise.all([leader(), leader({ firstName: 'Alt' })]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect((await db.query('SELECT 1 FROM members')).rowCount).toBe(1);
  });

  it('complete is refused and names what is missing', async () => {
    await boot();
    let res = await call('POST', '/complete');
    expect(res.status).toBe(400);
    let text = await res.text();
    expect(text).toContain('numele bisericii');
    expect(text).toContain('șablon');
    expect(text).toContain('confirmarea legală');
    await setName('Biserica Harului');
    await call('POST', '/template', { key: 'empty' });
    res = await call('POST', '/complete');
    text = await res.text();
    expect(text).not.toContain('numele bisericii');
    expect(text).not.toContain('șablon');
    expect(text).toContain('confirmarea legală');
    expect(await service.isComplete()).toBe(false);
  });

  it('complete marks the install and refreshes the gate', async () => {
    await boot();
    await setName('Biserica Harului');
    await call('POST', '/template', { key: 'empty' });
    expect((await call('POST', '/legal-acknowledgement')).status).toBe(200);
    expect((await call('POST', '/complete')).status).toBe(200);
    const row = (await db.query('SELECT completed_at, legal_acknowledged_at FROM setup_state')).rows[0];
    expect(row.completed_at).not.toBeNull();
    expect(row.legal_acknowledged_at).not.toBeNull();
    expect(await service.isComplete()).toBe(true);
    expect((await fetch(`${url}/api/v1/members`)).status).not.toBe(503); // the gate is open
    expect((await call('POST', '/complete')).status).toBe(404); // and the wizard routes are closed
    expect((await (await fetch(`${url}/api/v1/setup/status`)).json()).data.required).toBe(false);
  });
});
