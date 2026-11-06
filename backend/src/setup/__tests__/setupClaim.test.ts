import { readFileSync } from 'fs';
import { join } from 'path';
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

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { requireSetupComplete } from '../../middleware/requireSetupComplete';
import { errorHandler } from '../../middleware/errorHandler';
import authRoutes from '../../routes/auth.routes';
import { createSetupRouter } from '../setup.routes';
import { SetupService, ADMIN_EXISTS_MESSAGE, LOCKED_MESSAGE, WRONG_CODE_MESSAGE } from '../SetupService';
import { hashSetupCode } from '../setupCode';

const pg = new ThrowawayPostgres();
const PASSWORD = 'correct horse battery';
let db: Client;
let service: SetupService;
let server: ReturnType<typeof express.application.listen>;
let url: string;

async function boot(limiter?: express.RequestHandler): Promise<void> {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  // The proxy admin is injected: the expected proxyManaged value does not depend on this machine's environment
  service = new SetupService(undefined, undefined, undefined, undefined, () => '');
  const app = express();
  app.use(express.json());
  app.use('/api/v1', requireSetupComplete(service));
  app.use('/api/v1/setup', createSetupRouter(service, limiter));
  app.use('/api/v1/auth', authRoutes);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${url}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const claim = (code: string, email = 'boss@example.test', password = PASSWORD) => post('/api/v1/setup/admin', { code, email, password });
const claim2 = (code: string, headers: Record<string, string>) =>
  post('/api/v1/setup/admin', { code, email: 'boss@example.test', password: PASSWORD }, headers);
const adminRows = async () => (await db.query(
  `SELECT u.id, u.email, u.password FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE r.name = 'admin'`
)).rows;

describe.skipIf(!binDir)('first administrator claim', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  afterEach(() => { server?.close(); vi.restoreAllMocks(); });

  it('creates the admin, consumes the code and logs in', async () => {
    await boot();
    const code = (await service.issueCode())!;
    const res = await claim(code.toLowerCase().replace('-', ' '), 'Boss@Example.test');
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.accessToken).toBeTruthy();
    expect(data.user.roles).toContain('admin');
    const rows = await adminRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('boss@example.test');
    expect(rows[0].password).not.toContain(PASSWORD);
    expect(rows[0].password).toMatch(/^\$2[aby]\$10\$/);
    expect((await db.query('SELECT code_hash, failed_attempts, steps FROM setup_state')).rows[0])
      .toEqual({ code_hash: null, failed_attempts: 0, steps: { admin: 'done' } });
    expect((await db.query(`SELECT 1 FROM access_audit_log WHERE action = 'role_assigned' AND target_user_id = $1`, [rows[0].id])).rowCount).toBe(1);
    // the account works through the normal sign-in, and nothing else is asked for
    const login = await post('/api/v1/auth/login', { email: 'boss@example.test', password: PASSWORD });
    expect(login.status).toBe(200);
    expect((await (await fetch(`${url}/api/v1/setup/status`)).json()).data).toEqual({ required: true, adminExists: true, steps: { admin: 'done' }, proxyManaged: true });
  });

  it('a second claim with the same code is refused', async () => {
    await boot();
    const code = (await service.issueCode())!;
    expect((await claim(code)).status).toBe(200);
    const again = await claim(code, 'other@example.test');
    expect(again.status).toBe(409); // an admin exists now
    expect((await again.json()).message).toBe(ADMIN_EXISTS_MESSAGE);
    expect(await adminRows()).toHaveLength(1);
  });

  it('two simultaneous claims create exactly one admin', async () => {
    await boot();
    const code = (await service.issueCode())!;
    const results = await Promise.all([claim(code, 'a@example.test'), claim(code, 'b@example.test')]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await adminRows()).toHaveLength(1);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n).toBe(1);
  });

  it('a wrong code is refused with the same message for any reason', async () => {
    await boot();
    const code = (await service.issueCode())!;
    const wrong = await claim('AAAA-BBBB');
    expect(wrong.status).toBe(403);
    const wrongMessage = (await wrong.json()).message;
    expect(wrongMessage).toBe(WRONG_CODE_MESSAGE);
    // a code that was never issued reads the same as one that no longer exists
    await db.query('UPDATE setup_state SET code_hash = NULL');
    const none = await claim(code);
    expect(none.status).toBe(403);
    expect((await none.json()).message).toBe(wrongMessage);
    expect(await adminRows()).toHaveLength(0);
    // verify-code answers valid:false for both, without a reason
    const verify = await post('/api/v1/setup/verify-code', { code });
    expect((await verify.json()).data).toEqual({ valid: false });
  });

  it('verify-code accepts the right code without using it', async () => {
    await boot();
    const code = (await service.issueCode())!;
    expect((await (await post('/api/v1/setup/verify-code', { code })).json()).data).toEqual({ valid: true });
    expect((await claim(code)).status).toBe(200);
  });

  it('ten wrong codes lock it for 15 minutes even with the right code', async () => {
    await boot();
    const code = (await service.issueCode())!;
    for (let i = 0; i < 10; i++) expect((await claim('AAAA-BBBB')).status).toBe(403);
    const locked = await claim(code);
    expect(locked.status).toBe(429);
    expect((await locked.json()).message).toBe(LOCKED_MESSAGE);
    // a locked wrong code answers exactly like a locked right one
    const lockedWrong = await claim('AAAA-BBBB');
    expect(lockedWrong.status).toBe(429);
    expect((await lockedWrong.json()).message).toBe(LOCKED_MESSAGE);
    expect((await post('/api/v1/setup/verify-code', { code })).status).toBe(429);
    const { rows } = await db.query(`SELECT EXTRACT(EPOCH FROM (locked_until - NOW())) AS seconds FROM setup_state`);
    expect(Number(rows[0].seconds)).toBeGreaterThan(14 * 60);
    expect(Number(rows[0].seconds)).toBeLessThanOrEqual(15 * 60);
    expect(await adminRows()).toHaveLength(0);
    await db.query(`UPDATE setup_state SET locked_until = NOW() - interval '1 second'`);
    expect((await claim(code)).status).toBe(200);
  });

  it('refuses a password under 8 characters and a bad email without spending the code', async () => {
    await boot();
    const code = (await service.issueCode())!;
    const short = await claim(code, 'boss@example.test', 'short');
    expect(short.status).toBe(400);
    expect((await claim(code, 'not-an-email')).status).toBe(400);
    expect((await claim('X'.repeat(500))).status).toBe(400); // length is capped before any work
    expect(await adminRows()).toHaveLength(0);
    expect((await claim(code)).status).toBe(200);
  });

  it('refuses when an admin already exists, even with a valid code', async () => {
    await boot();
    const { rows } = await db.query(`INSERT INTO users (email, password, is_active) VALUES ('old@example.test', 'x', true) RETURNING id`);
    await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'admin'`, [rows[0].id]);
    await db.query('UPDATE setup_state SET code_hash = $1', [hashSetupCode('AAAA-BBBB')]);
    const res = await claim('AAAA-BBBB');
    expect(res.status).toBe(409);
    expect((await res.json()).message).toBe(ADMIN_EXISTS_MESSAGE);
    expect(await adminRows()).toHaveLength(1);
  });

  it('keeps the code when the email is already taken', async () => {
    await boot();
    await db.query(`INSERT INTO users (email, password, is_active) VALUES ('taken@example.test', 'x', true)`);
    await db.query('UPDATE setup_state SET completed_at = NULL');
    const code = (await service.issueCode())!;
    expect((await claim(code, 'TAKEN@example.test')).status).toBe(409);
    expect((await claim(code, 'free@example.test')).status).toBe(200);
  });

  it('every /setup route answers 404 once complete, except status', async () => {
    await boot();
    await db.query('UPDATE setup_state SET completed_at = NOW()');
    for (const path of ['/api/v1/setup/admin', '/API/V1/setup/admin', '/api/v1/SETUP/Admin', '/api/v1/setup/admin/', '/api/v1/setup/verify-code', '/API/V1/Setup/Verify-Code']) {
      const res = await post(path, { code: 'AAAA-BBBB', email: 'x@example.test', password: PASSWORD });
      expect(res.status, path).toBe(404);
    }
    for (const path of ['/api/v1/setup/status', '/API/V1/SETUP/STATUS']) {
      const res = await fetch(`${url}${path}`);
      expect(res.status, path).toBe(200);
      expect((await res.json()).data).toEqual({ required: false, adminExists: false, steps: {} });
    }
    expect(await adminRows()).toHaveLength(0);
  });

  it('status is public and carries only required, adminExists, steps and proxyManaged', async () => {
    await boot();
    await service.issueCode();
    const body = await (await fetch(`${url}/api/v1/setup/status`)).json();
    expect(body.data.proxyManaged).toBe(true);
    expect(Object.keys(body.data).sort()).toEqual(['adminExists', 'proxyManaged', 'required', 'steps']);
  });

  it('the code never appears in logs or responses', async () => {
    await boot();
    const code = (await service.issueCode())!;
    const seen: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { seen.push(args.map(String).join(' ')); });
    }
    const bodies: string[] = [];
    for (const attempt of [claim('AAAA-BBBB'), post('/api/v1/setup/verify-code', { code: 'AAAA-BBBB' }), claim(code, 'boss@example.test', 'short'), claim(code)]) {
      bodies.push(await (await attempt).text());
    }
    bodies.push(await (await fetch(`${url}/api/v1/setup/status`)).text());
    const compact = code.replace('-', '');
    for (const text of [...seen, ...bodies]) {
      expect(text).not.toContain(code);
      expect(text).not.toContain(compact);
      expect(text).not.toContain(hashSetupCode(code));
      expect(text).not.toContain(PASSWORD);
    }
  });

  it('only verify-code and admin pass through the limiter; status does not', async () => {
    let hits = 0;
    await boot((_req, _res, next) => { hits++; next(); });
    await fetch(`${url}/api/v1/setup/status`);
    expect(hits).toBe(0);
    await post('/api/v1/setup/verify-code', { code: 'AAAA-BBBB' });
    await claim('AAAA-BBBB');
    expect(hits).toBe(2);
  });

  it('index.ts gives the limiter to the setup router', () => {
    const source = readFileSync(join(__dirname, '../../index.ts'), 'utf8');
    expect(source).toContain('/setup`, createSetupRouter(setupService, authLimiter)');
  });

  it('a long X-Forwarded-For does not break the claim; the address comes from req.ip', async () => {
    await boot();
    const code = (await service.issueCode())!;
    const res = await claim2(code, { 'X-Forwarded-For': '9'.repeat(300) });
    expect(res.status).toBe(200);
    const { rows } = await db.query('SELECT ip_address FROM refresh_tokens');
    expect(rows[0].ip_address.length).toBeLessThanOrEqual(45);
  });

  it('a late setup:code cannot store a code once an admin exists', async () => {
    await boot();
    const code = (await service.issueCode())!;
    expect((await claim(code)).status).toBe(200);
    expect(await service.issueCode()).toBeNull();
    expect((await db.query('SELECT code_hash FROM setup_state')).rows[0].code_hash).toBeNull();
  });

  it('two immediate logins both succeed', async () => {
    await boot();
    const code = (await service.issueCode())!;
    expect((await claim(code)).status).toBe(200);
    const logins = await Promise.all([1, 2].map(() => post('/api/v1/auth/login', { email: 'boss@example.test', password: PASSWORD })));
    expect(logins.map(r => r.status)).toEqual([200, 200]);
  });
});
