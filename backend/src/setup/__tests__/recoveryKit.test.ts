import { spawnSync } from 'child_process';
import { readFileSync } from 'fs';
import { AddressInfo } from 'net';
import { join } from 'path';
import bcrypt from 'bcrypt';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
// authenticate reads live access from the database; tests take it from the signed token.
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));

import { ThrowawayPostgres, binDir, mustRun } from '../../test/throwawayPostgres';
import { buildRecoveryKit, COOLIFY_VARIABLES } from '../recoveryKit';
import { createRecoveryKitRouter } from '../../routes/recoveryKit.routes';
import { formatSecretValue, secretNames } from '../backupSecrets';
import { config } from '../../config/env';

const SECRETS = {
  JWT_SECRET: 'jwt-secret-value',
  JWT_REFRESH_SECRET: 'jwt-refresh-value',
  EMAIL_SETTINGS_ENCRYPTION_KEY: 'a'.repeat(64),
  PUBLIC_CERTIFICATE_VERIFICATION_SECRET: 'cert-secret-value',
  DB_PASSWORD: "a'b $c d",
};
const VAPID = { publicKey: 'vapid-public-from-keys', privateKey: 'vapid-private-from-keys' };
const ENV = (): NodeJS.ProcessEnv => ({
  ...SECRETS, PATH: '/path-value/bin', HOME: '/home-value', APP_VERSION: '1.4.2',
  VAPID_PUBLIC_KEY: 'vapid-public-from-env', VAPID_PRIVATE_KEY: 'vapid-private-from-env',
});
const NOW = new Date('2026-11-10T09:30:00Z');

/** The value a line of the kit gives back when read by deploy/restore-secrets.sh */
function parsedByRestore(line: string): string {
  const raw = line.slice(line.indexOf('=') + 1);
  const script = join(__dirname, '../../../../deploy/restore-secrets.sh');
  const result = spawnSync('bash', ['-c', 'source "$1"; IFS= read -r raw; parse_secret_value "$raw" && printf %s "$PARSED"', 'bash', script], { encoding: 'utf8', input: raw + '\n' });
  expect(result.status).toBe(0);
  return result.stdout;
}

it('round trips literal backslashes and quotes and rejects extra records', () => {
  for (const value of ["a\\'b", "a\\\\'b", "a'b", 'a\\']) {
    expect(parsedByRestore('JWT_SECRET=' + formatSecretValue(value))).toBe(value);
  }
  for (const delimiter of ['\r', '\n', '\0']) {
    expect(() => formatSecretValue('first' + delimiter + 'JWT_SECRET=second')).toThrow();
  }
  expect(secretNames({ 'JWT_invalid\nKEY': 'value', JWT_extra: 'example' })).toEqual(['JWT_extra']);
});

describe('buildRecoveryKit', () => {
  const kit = buildRecoveryKit(ENV(), VAPID, NOW);
  const lines = kit.content.split('\n');

  it('names the file after the day', () => {
    expect(kit.fileName).toBe('kit-recuperare-2026-11-10.txt');
  });

  it('holds every secret with its value, and no other environment value', () => {
    for (const name of Object.keys(SECRETS)) expect(lines.some(line => line.startsWith(`${name}=`))).toBe(true);
    expect(kit.content).toContain('JWT_SECRET=jwt-secret-value');
    expect(kit.content).not.toContain('/path-value');
    expect(kit.content).not.toContain('/home-value');
    expect(kit.content).not.toMatch(/^(PATH|HOME)=/m);
  });

  it('takes the VAPID pair from the loaded keys, not from the environment', () => {
    expect(lines).toContain('VAPID_PUBLIC_KEY=vapid-public-from-keys');
    expect(lines).toContain('VAPID_PRIVATE_KEY=vapid-private-from-keys');
    expect(kit.content).not.toContain('from-env');
  });

  it('holds the version, the date and a blank S3 section', () => {
    expect(lines).toContain('APP_VERSION=1.4.2');
    expect(kit.content).toContain('2026-11-10');
    expect(kit.content).toContain('Date S3 (completați de mână)');
  });

  it('writes a value that restore-secrets.sh reads back unchanged', () => {
    const line = lines.find(l => l.startsWith('DB_PASSWORD='))!;
    expect(parsedByRestore(line)).toBe("a'b $c d");
  });

  it('names the Coolify variable of each secret the compose file maps, in a comment line above it', () => {
    // The mapping as deploy/compose.coolify.yml writes it: NAME: ${SERVICE_<GENERATOR>_<IDENTIFIER>}
    const compose = readFileSync(join(__dirname, '../../../../deploy/compose.coolify.yml'), 'utf8');
    const fromCompose = Object.fromEntries([...compose.matchAll(/^\s+([A-Z_]+): \$\{(SERVICE_(?:PASSWORD|HEX)_[A-Z0-9_]+)\}\s*$/gm)]
      .filter(([, name]) => !name.startsWith('POSTGRES_')).map(([, name, coolify]) => [name, coolify]));
    expect(Object.keys(fromCompose)).toHaveLength(5);
    expect(COOLIFY_VARIABLES).toEqual(fromCompose);
    for (const [name, coolify] of Object.entries(fromCompose)) {
      const at = lines.findIndex(line => line.startsWith(`${name}=`));
      expect(lines[at - 1]).toBe(`# În Coolify: ${coolify}`);
    }
    // The other lines keep their own name on Coolify: no comment above them
    for (const name of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'APP_VERSION']) {
      expect(lines[lines.findIndex(line => line.startsWith(`${name}=`)) - 1]).not.toMatch(/În Coolify/);
    }
    expect(kit.content).toContain('fără ghilimele');
    expect(kit.content).not.toContain('cu aceleași nume');
  });

  it('stays a file of NAME=value lines and comments that restore-secrets.sh reads', () => {
    for (const line of lines) expect(line === '' || line.startsWith('#') || /^[A-Z_][A-Z0-9_]*=/.test(line)).toBe(true);
    for (const line of lines.filter(l => /^[A-Z_][A-Z0-9_]*='/.test(l))) expect(() => parsedByRestore(line)).not.toThrow();
    expect(parsedByRestore(lines.find(l => l.startsWith('JWT_SECRET='))!)).toBe('jwt-secret-value');
  });

  it('holds WEBAUTHN_RP_ID when it is set, under its own name with its Coolify line, and nothing when it is not', () => {
    expect(kit.content).not.toContain('WEBAUTHN_RP_ID');
    const withRpId = buildRecoveryKit({ ...ENV(), WEBAUTHN_RP_ID: 'example.test' }, VAPID, NOW);
    const rpLines = withRpId.content.split('\n');
    const at = rpLines.indexOf('WEBAUTHN_RP_ID=example.test');
    expect(at).toBeGreaterThan(0);
    expect(rpLines[at - 1]).toBe('# În Coolify: WEBAUTHN_RP_ID');
    expect(parsedByRestore(rpLines[at])).toBe('example.test');
    for (const line of rpLines) expect(line === '' || line.startsWith('#') || /^[A-Z_][A-Z0-9_]*=/.test(line)).toBe(true);
    // An old kit without the line is no longer up to date once it is set; an empty value counts as not set
    expect(withRpId.fingerprint).not.toBe(kit.fingerprint);
    expect(buildRecoveryKit({ ...ENV(), WEBAUTHN_RP_ID: '' }, VAPID, NOW).fingerprint).toBe(kit.fingerprint);
    expect(buildRecoveryKit({ ...ENV(), WEBAUTHN_RP_ID: '' }, VAPID, NOW).content).not.toContain('WEBAUTHN_RP_ID');
  });

  it('has a fingerprint that follows the secrets only', () => {
    expect(kit.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(buildRecoveryKit({ ...ENV(), APP_VERSION: '9.9.9' }, VAPID, new Date('2027-01-01')).fingerprint).toBe(kit.fingerprint);
    expect(buildRecoveryKit({ ...ENV(), JWT_SECRET: 'changed' }, VAPID, NOW).fingerprint).not.toBe(kit.fingerprint);
    expect(buildRecoveryKit(ENV(), { ...VAPID, privateKey: 'other' }, NOW).fingerprint).not.toBe(kit.fingerprint);
  });
});

const PASSWORD = 'Parola-admin-1';
const pg = new ThrowawayPostgres();
let db: Client;
let env: NodeJS.ProcessEnv;
let adminId: number;

const app = express();
app.use(express.json());
app.use('/recovery-kit', createRecoveryKitRouter((_req, _res, next) => next(), { env: () => env, vapid: () => VAPID, now: () => NOW }));
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});
let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const token = (roles: string[]) => jwt.sign({ userId: adminId, email: 'admin@example.test', roles, permissions: [] }, config.jwt.secret);
const download = (password: string, roles = ['admin']) => fetch(`${baseUrl}/recovery-kit`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(roles)}` },
  body: JSON.stringify({ password }),
});
const status = async () => (await (await fetch(`${baseUrl}/recovery-kit/status`, { headers: { Authorization: `Bearer ${token(['admin'])}` } })).json()).data;
const storedFingerprint = async () =>
  (await db.query(`SELECT setting_value FROM church_settings WHERE setting_key = 'recovery_kit_fingerprint'`)).rows[0]?.setting_value ?? null;
const auditRows = async () => (await db.query(`SELECT actor_user_id, details FROM access_audit_log WHERE action = 'recovery_kit_downloaded'`)).rows;

describe.skipIf(!binDir)('recovery kit API', () => {
  beforeAll(async () => {
    await pg.start('999');
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 180000);
  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pg.stop();
  });
  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    env = ENV();
    const hash = await bcrypt.hash(PASSWORD, 4);
    adminId = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('admin@example.test', $1, true) RETURNING id`, [hash])).rows[0].id;
  });

  it('refuses someone who is not an admin', async () => {
    expect((await download(PASSWORD, ['pastor'])).status).toBe(403);
  });

  it('refuses a missing password', async () => {
    expect((await download('')).status).toBe(400);
    expect(await storedFingerprint()).toBeNull();
  });

  it('refuses a wrong password: no file, no setting, no audit row', async () => {
    const response = await download('wrong-password');
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.message).toMatch(/parol/i);
    expect(body.code).toBe('wrong_password');
    expect(response.headers.get('content-disposition')).toBeNull();
    expect(await storedFingerprint()).toBeNull();
    expect(await auditRows()).toEqual([]);
  });

  it('sends the kit as an attachment and records the download without any value', async () => {
    const response = await download(PASSWORD);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="kit-recuperare-2026-11-10.txt"');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const text = await response.text();
    expect(text).toContain('JWT_SECRET=jwt-secret-value');

    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_user_id).toBe(adminId);
    const details = JSON.stringify(rows[0].details);
    for (const value of [...Object.values(SECRETS), VAPID.publicKey, VAPID.privateKey]) expect(details).not.toContain(value);
  });

  it('is up to date only after a download, until a secret changes', async () => {
    expect(await status()).toEqual({ upToDate: false });
    expect((await download(PASSWORD)).status).toBe(200);
    expect(await status()).toEqual({ upToDate: true });
    env = { ...env, JWT_SECRET: 'rotated' };
    expect(await status()).toEqual({ upToDate: false });
  });
});

if (!binDir && mustRun) {
  it('needs PostgreSQL binaries (initdb, pg_ctl) when CI or REQUIRE_PG is set', () => {
    throw new Error('Install PostgreSQL binaries to run the recovery kit API tests');
  });
}
