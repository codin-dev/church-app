import { execFileSync, spawn } from 'child_process';
import { chmodSync, existsSync, lstatSync, symlinkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Client } from 'pg';
import bcrypt from 'bcrypt';
import express from 'express';
import { AuthService } from '../../services/AuthService';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir, mustRun } from '../../test/throwawayPostgres';
import { requireSetupComplete } from '../../middleware/requireSetupComplete';
import { errorHandler } from '../../middleware/errorHandler';
import { invalidateAccess } from '../../access/accessCache';
import { createSetupRouter } from '../setup.routes';
import { SetupService } from '../SetupService';
import { BACKUP_BUSY_MESSAGE, BACKUP_FAILED_MESSAGE, BackupRunService } from '../BackupRunService';
import { parseKeep, pruneArchives, pruneSafely } from '../backupRetention';
import { BACKUP_LOCK_KEY } from '../backupLock';
import { BACKUP_CLI_TIMEOUT_MS } from '../BackupRunService';

const pg = new ThrowawayPostgres();
let db: Client;
let work: string;
let backupDir: string;
let uploadsDir: string;

function envFor(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const { host, port, user } = pg.connection;
  return {
    PATH: `${binDir}:${process.env.PATH}`,
    DB_HOST: host, DB_PORT: String(port), DB_USER: user, DB_NAME: db.database,
    BACKUP_DIR: backupDir, UPLOADS_DIR: uploadsDir,
    ...extra,
  };
}

async function freshState(): Promise<void> {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  await db.query('CREATE TABLE backup_marker (id int PRIMARY KEY, note text)');
  await db.query(`INSERT INTO backup_marker VALUES (1, 'kept')`);
  work = mkdtempSync(join(tmpdir(), 'chapp-backup-test-'));
  backupDir = join(work, 'backups');
  uploadsDir = join(work, 'uploads');
  mkdirSync(join(uploadsDir, 'documents'), { recursive: true });
  writeFileSync(join(uploadsDir, 'documents', 'a.txt'), 'hello');
}

const extract = (file: string): string => {
  const dest = join(work, `x-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dest);
  execFileSync('tar', ['-xzf', join(backupDir, file), '-C', dest]);
  return dest;
};

/** A fake command first on the PATH (pg_dump by default), for the failure and timeout cases */
function fakeDump(body: string, tool = 'pg_dump'): string {
  const dir = join(work, 'fake-bin');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, tool), `#!/bin/sh\n${body}\n`);
  chmodSync(join(dir, tool), 0o755);
  return `${dir}:${binDir}:${process.env.PATH}`;
}
const secretDirs = () => readdirSync(tmpdir()).filter(name => name.startsWith('chapp-secrets-'));

// Without PostgreSQL tools the suite is skipped, except under REQUIRE_PG/CI where it must fail loudly
if (!binDir && mustRun) it('needs PostgreSQL client tools (pg_dump, pg_restore)', () => { throw new Error('PostgreSQL binaries not found'); });

// These tests run a real pg_dump: under the load of the full suite (and of a release) a run can pass 5 seconds
describe.skipIf(!binDir)('test backup run', { timeout: 30000 }, () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  afterEach(() => { if (work) rmSync(work, { recursive: true, force: true }); vi.restoreAllMocks(); });

  it('produces one archive with the database, uploads and the secrets file', async () => {
    await freshState();
    const secrets = join(work, 'secrets.env');
    writeFileSync(secrets, 'JWT_SECRET=abc\n');
    const result = await new BackupRunService({ env: envFor({ SECRETS_FILE: secrets }) }).run();
    expect(result.sameServer).toBe(true);
    expect(result.file).toMatch(/^chapp-backup-\d{8}T\d{6}Z-[A-Za-z0-9]+\.tar\.gz$/);
    expect(result.sizeBytes).toBe(statSync(join(backupDir, result.file)).size);
    const dest = extract(result.file);
    expect(readdirSync(dest).sort()).toEqual(['database.dump', 'manifest.json', 'secrets.env', 'uploads']);
    expect(readFileSync(join(dest, 'uploads', 'documents', 'a.txt'), 'utf8')).toBe('hello');
    expect(readFileSync(join(dest, 'secrets.env'), 'utf8')).toBe('JWT_SECRET=abc\n');
    // only the archive is left behind, and two runs do not collide
    const second = await new BackupRunService({ env: envFor() }).run();
    expect(second.file).not.toBe(result.file);
    expect(readdirSync(backupDir).sort()).toEqual([result.file, second.file].sort());
  });

  it('a missing uploads folder is fine, a missing secrets file is not', async () => {
    await freshState();
    rmSync(uploadsDir, { recursive: true });
    const ok = await new BackupRunService({ env: envFor() }).run();
    expect(readdirSync(extract(ok.file)).sort()).toEqual(['database.dump', 'manifest.json', 'secrets.env']); // no uploads folder; DB_USER makes a secrets file
    await expect(new BackupRunService({ env: envFor({ SECRETS_FILE: join(work, 'nope.env') }) }).run())
      .rejects.toMatchObject({ statusCode: 500, message: BACKUP_FAILED_MESSAGE });
    expect(readdirSync(backupDir)).toEqual([ok.file]);
  });

  it('the archive has a manifest with the version and the last migration', async () => {
    await freshState();
    await db.query('CREATE TABLE pgmigrations (id serial PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp DEFAULT now())');
    await db.query(`INSERT INTO pgmigrations (name) VALUES ('083_temporary_password'), ('084_next_one')`);
    const { file } = await new BackupRunService({ env: envFor({ APP_VERSION: '1.4.2' }) }).run();
    const manifest = JSON.parse(readFileSync(join(extract(file), 'manifest.json'), 'utf8'));
    expect(Object.keys(manifest).sort()).toEqual(['appVersion', 'createdAt', 'lastMigration']);
    expect(manifest.appVersion).toBe('1.4.2');
    expect(manifest.lastMigration).toBe('084_next_one');
    expect(new Date(manifest.createdAt).getTime()).toBeGreaterThan(Date.now() - 60000);
  });

  it('a manifest without a readable migration table still backs up, with null', async () => {
    await freshState();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { file } = await new BackupRunService({ env: envFor() }).run();
    const manifest = JSON.parse(readFileSync(join(extract(file), 'manifest.json'), 'utf8'));
    expect(manifest).toMatchObject({ appVersion: 'unknown', lastMigration: null });
  });

  it('a second backup while one runs is refused, also when the other run is another process', async () => {
    await freshState();
    const other = await pg.connect(db.database!);
    await other.query('SELECT pg_advisory_lock($1)', [BACKUP_LOCK_KEY]); // another session holds the lock
    await expect(new BackupRunService({ env: envFor() }).run()).rejects.toMatchObject({ statusCode: 409, message: BACKUP_BUSY_MESSAGE });
    await other.query('SELECT pg_advisory_unlock($1)', [BACKUP_LOCK_KEY]);
    const { file } = await new BackupRunService({ env: envFor() }).run();
    expect(readdirSync(backupDir)).toEqual([file]);
  });

  it('twelve processes at once: exactly one holds the lock and the others are refused without an exception', async () => {
    await freshState();
    const { host, port, user } = pg.connection;
    const script = join(work, 'contender.ts');
    writeFileSync(script, `
      import { Pool } from 'pg';
      import { acquireBackupLock } from ${JSON.stringify(join(__dirname, '../backupLock'))};
      (async () => {
        const pool = new Pool({ host: ${JSON.stringify(host)}, port: ${port}, user: ${JSON.stringify(user)}, database: ${JSON.stringify(db.database)}, max: 2 });
        const lock = await acquireBackupLock(pool);
        console.log(lock ? 'HOLD' : 'BUSY');
        if (lock) await new Promise(r => setTimeout(r, 2500));
        if (lock) await lock.release();
        await pool.end();
      })().catch(e => { console.log('ERROR ' + e.message); process.exit(1); });
    `);
    const run = () => new Promise<string>(resolve => {
      const child = spawn(process.execPath, ['-r', 'ts-node/register/transpile-only', script], { cwd: join(__dirname, '../../..'), env: { ...process.env, NODE_PATH: join(__dirname, '../../../node_modules') }, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      child.stdout.on('data', c => { out += c; });
      child.stderr.on('data', c => { out += c; });
      child.on('close', () => resolve(out.trim()));
    });
    const results = await Promise.all(Array.from({ length: 12 }, run));
    expect(results.filter(r => r === 'HOLD')).toHaveLength(1);
    expect(results.filter(r => r === 'BUSY')).toHaveLength(11);
  }, 120000);

  it('a failure to take the lock follows the failure contract', async () => {
    await freshState();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const connect = vi.spyOn(holder.pool!, 'connect').mockRejectedValue(new Error('connection refused to db-host'));
    const error = await new BackupRunService({ env: envFor() }).run().catch(e => e);
    connect.mockRestore();
    expect(error.statusCode).toBe(500);
    expect(error.message).toBe(BACKUP_FAILED_MESSAGE);
    expect(existsSync(backupDir)).toBe(false);
  });

  it('a timeout set by the caller replaces the ten-minute default', async () => {
    await freshState();
    const path = fakeDump('sleep 30');
    const started = Date.now();
    await expect(new BackupRunService({ timeoutMs: 500, graceMs: 200, env: { ...envFor(), PATH: path } }).run()).rejects.toMatchObject({ message: BACKUP_FAILED_MESSAGE });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(BACKUP_CLI_TIMEOUT_MS).toBeGreaterThan(10 * 60 * 1000);
  });

  describe('keeping the newest archives', () => {
    const name = (stamp: string, tail = 'abc123') => `chapp-backup-${stamp}-${tail}.tar.gz`;

    it('keeps the newest BACKUP_KEEP archives and never deletes the one just made', async () => {
      await freshState();
      mkdirSync(backupDir, { recursive: true });
      const old = ['20250101T010000Z', '20250102T010000Z', '20250103T010000Z', '20250104T010000Z'].map(s => name(s));
      for (const file of old) writeFileSync(join(backupDir, file), 'x');
      writeFileSync(join(backupDir, 'notes.txt'), 'not an archive');
      const removed = pruneArchives(backupDir, 2, old[0]); // the oldest was "just made" (a clock set back)
      expect(removed.sort()).toEqual([old[1]]);
      expect(readdirSync(backupDir).sort()).toEqual([old[0], old[2], old[3], 'notes.txt']);
    });

    it('a failing prune is logged and does not turn a good backup into a failure', async () => {
      const logged: string[] = [];
      vi.spyOn(console, 'error').mockImplementation((line: unknown) => { logged.push(String(line)); });
      expect(pruneSafely(join(tmpdir(), 'chapp-no-such-folder'), 7, 'chapp-backup-20250101T000000Z-a.tar.gz')).toEqual([]);
      expect(logged.join('\n')).toContain('Retention failed');
    });

    it('treats a missing or invalid BACKUP_KEEP as 7 and prunes by time, not by file order', async () => {
      expect([undefined, '', '0', '00', '007', '-3', 'abc', '2.5', ' 3'].map(parseKeep)).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 7]);
      expect(parseKeep('3')).toBe(3);
      await freshState();
      mkdirSync(backupDir, { recursive: true });
      for (let day = 1; day <= 9; day++) writeFileSync(join(backupDir, name(`2025010${day}T010000Z`, day % 2 ? 'zzz' : 'aaa')), 'x');
      pruneArchives(backupDir, parseKeep(undefined), name('20250109T010000Z', 'zzz'));
      expect(readdirSync(backupDir).sort()).toEqual([3, 4, 5, 6, 7, 8, 9].map(day => name(`2025010${day}T010000Z`, day % 2 ? 'zzz' : 'aaa')));
    });
  });

  it('the archive is readable by pg_restore --list', async () => {
    await freshState();
    const { file } = await new BackupRunService({ env: envFor() }).run();
    const listing = execFileSync(join(binDir!, 'pg_restore'), ['--list', join(extract(file), 'database.dump')], { encoding: 'utf8' });
    expect(listing).toContain('backup_marker');
  });

  it('the archive is readable only by its owner', async () => {
    await freshState();
    const secrets = join(work, 'secrets.env');
    writeFileSync(secrets, 'JWT_SECRET=abc\n');
    chmodSync(secrets, 0o644);
    const { file } = await new BackupRunService({ env: envFor({ SECRETS_FILE: secrets }) }).run();
    expect(statSync(join(backupDir, file)).mode & 0o777).toBe(0o600);
    expect(statSync(backupDir).mode & 0o077).toBe(0); // created by the script
  });

  it('a failed dump leaves no partial file, reports a Romanian message and hides the password', async () => {
    await freshState();
    const secret = 'hunter2-secret-password';
    const path = fakeDump(`echo "partial" > "\${3#--file=}"; echo "connection failed with $PGPASSWORD" >&2; exit 1`);
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => { logged.push(String(line)); });
    const error = await new BackupRunService({ env: { ...envFor({ DB_PASSWORD: secret }), PATH: path } }).run().catch(e => e);
    expect(error.statusCode).toBe(500);
    expect(error.message).toBe(BACKUP_FAILED_MESSAGE);
    expect(JSON.stringify(error)).not.toContain(secret);
    expect(logged.join('\n')).toContain('connection failed');
    expect(logged.join('\n')).not.toContain(secret);
    expect(readdirSync(backupDir)).toEqual([]);
  });

  it('the password reaches pg_dump through the environment, not the command line', async () => {
    await freshState();
    const record = join(work, 'seen.txt');
    const path = fakeDump(`echo "$*" > "${record}"; echo "$PGPASSWORD" >> "${record}"; echo dump > "\${3#--file=}"`);
    await new BackupRunService({ env: { ...envFor({ DB_PASSWORD: 'pw-from-env' }), PATH: path } }).run();
    const [args, password] = readFileSync(record, 'utf8').split('\n');
    expect(args).not.toContain('pw-from-env');
    expect(password).toBe('pw-from-env');
  });

  it('a timeout kills the run and leaves nothing behind', async () => {
    await freshState();
    const path = fakeDump('sleep 30');
    const error = await new BackupRunService({ timeoutMs: 700, env: { ...envFor(), PATH: path } }).run().catch(e => e);
    expect(error.message).toBe(BACKUP_FAILED_MESSAGE);
    await new Promise(r => setTimeout(r, 300));
    expect(readdirSync(backupDir)).toEqual([]);
  });

  it('writes the secrets from the environment to the archive and leaves no copy or value behind', async () => {
    await freshState();
    const before = secretDirs();
    const env = envFor({
      JWT_SECRET: 'jwt-secret-value-1', JWT_REFRESH_SECRET: 'jwt-refresh-value-2', EMAIL_SETTINGS_ENCRYPTION_KEY: 'a'.repeat(64),
      PUBLIC_CERTIFICATE_VERIFICATION_SECRET: 'cert-secret-value-3', VAPID_PRIVATE_KEY: 'vapid-private-value-4', VAPID_PUBLIC_KEY: 'vapid-public-value-5',
      DB_PASSWORD: 'db-password-value-6', NODE_ENV: 'production',
    });
    const logged: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => { logged.push(String(line)); });
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => { logged.push(String(line)); });
    const result = await new BackupRunService({ env }).run().catch(e => e);
    // the throwaway server trusts everyone, so a password does not stop the dump
    const dest = extract(result.file);
    const text = readFileSync(join(dest, 'secrets.env'), 'utf8');
    for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'EMAIL_SETTINGS_ENCRYPTION_KEY', 'PUBLIC_CERTIFICATE_VERIFICATION_SECRET', 'VAPID_PRIVATE_KEY', 'VAPID_PUBLIC_KEY', 'DB_PASSWORD']) {
      expect(text, key).toContain(`${key}=`);
    }
    expect(text).not.toContain('NODE_ENV');
    expect(JSON.stringify(result)).not.toContain('secret-value');
    expect(logged.join('\n')).not.toContain('secret-value');
    expect(secretDirs()).toEqual(before);
  });

  it('removes the generated secrets file when the run fails, and an explicit SECRETS_FILE wins', async () => {
    await freshState();
    const before = secretDirs();
    const failing = fakeDump('exit 1');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(new BackupRunService({ env: { ...envFor({ JWT_SECRET: 'jwt-secret-value-1' }), PATH: failing } }).run()).rejects.toMatchObject({ message: BACKUP_FAILED_MESSAGE });
    expect(secretDirs()).toEqual(before);
    const own = join(work, 'own.env');
    writeFileSync(own, 'ONLY=mine\n');
    const { file } = await new BackupRunService({ env: envFor({ SECRETS_FILE: own, JWT_SECRET: 'jwt-secret-value-1' }) }).run();
    expect(readFileSync(join(extract(file), 'secrets.env'), 'utf8')).toBe('ONLY=mine\n');
    expect(secretDirs()).toEqual(before);
  });

  it('a slow archive step is stopped at the deadline, leaves nothing behind and frees the lock', async () => {
    await freshState();
    const path = fakeDump('sleep 30', 'tar');
    const started = Date.now();
    const service = new BackupRunService({ timeoutMs: 600, graceMs: 300, env: { ...envFor(), PATH: path } });
    await expect(service.run()).rejects.toMatchObject({ message: BACKUP_FAILED_MESSAGE });
    expect(Date.now() - started).toBeLessThan(5000);
    await new Promise(r => setTimeout(r, 300));
    expect(readdirSync(backupDir)).toEqual([]);
    expect((await new BackupRunService({ env: envFor() }).run()).file).toMatch(/\.tar\.gz$/); // not locked
  });

  it('a step that ignores SIGTERM is killed after the grace period', async () => {
    await freshState();
    const path = fakeDump("trap '' TERM; sleep 30");
    const started = Date.now();
    await expect(new BackupRunService({ timeoutMs: 400, graceMs: 400, env: { ...envFor(), PATH: path } }).run()).rejects.toMatchObject({ message: BACKUP_FAILED_MESSAGE });
    expect(Date.now() - started).toBeLessThan(5000);
    expect((await new BackupRunService({ env: envFor() }).run()).file).toMatch(/\.tar\.gz$/);
  });

  it('removes work folders left by a killed run', async () => {
    await freshState();
    mkdirSync(join(backupDir, '.backup-work.stale1'), { recursive: true });
    writeFileSync(join(backupDir, '.backup-work.stale1', 'database.dump'), 'half');
    const { file } = await new BackupRunService({ env: envFor() }).run();
    expect(readdirSync(backupDir)).toEqual([file]);
  });

  it('stores links in the uploads as links: an outside link and a dangling one do not fail the backup', async () => {
    await freshState();
    const outside = join(work, 'outside.txt');
    writeFileSync(outside, 'not part of the uploads');
    symlinkSync(outside, join(uploadsDir, 'documents', 'outside-link'));
    symlinkSync(join(work, 'missing-target'), join(uploadsDir, 'dangling-link'));
    const { file } = await new BackupRunService({ env: envFor() }).run();
    const dest = extract(file);
    expect(lstatSync(join(dest, 'uploads', 'documents', 'outside-link')).isSymbolicLink()).toBe(true);
    expect(lstatSync(join(dest, 'uploads', 'dangling-link')).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(dest, 'uploads', 'documents', 'a.txt'), 'utf8')).toBe('hello');
    expect(lstatSync(join(dest, 'uploads')).isSymbolicLink()).toBe(false);
    expect(execFileSync('tar', ['-tzf', join(backupDir, file)], { encoding: 'utf8' })).not.toContain('not part of the uploads');
  });

  it('writes secret values in single quotes, so $ and quotes survive an env_file', async () => {
    await freshState();
    const { file } = await new BackupRunService({ env: envFor({ JWT_SECRET: "pa$w'rd with space", JWT_REFRESH_SECRET: 'plain-value_1', DB_USER_X: 'ignored' }) }).run();
    const text = readFileSync(join(extract(file), 'secrets.env'), 'utf8');
    expect(text).toContain("JWT_SECRET='pa$w\\'rd with space'");
    expect(text).toContain('JWT_REFRESH_SECRET=plain-value_1');
    expect(text).toContain('DB_USER=');
    expect(text).not.toContain('REDIS_PASSWORD');
  });

  it('does not copy the uploads', async () => {
    await freshState();
    fakeDump('echo dump > "${3#--file=}"');
    // a tar that lists the work folder first: the uploads there are a link, not a copy
    const spy = join(work, 'work-listing.txt');
    const path = fakeDump(`ls -l "$4" > "${spy}"; exec /usr/bin/tar "$@"`, 'tar');
    await new BackupRunService({ env: { ...envFor(), PATH: path } }).run();
    expect(readFileSync(spy, 'utf8')).toMatch(/uploads -> /);
  });

  describe('through the route', () => {
    let server: ReturnType<typeof express.application.listen>;
    let url: string;
    let token: string;
    afterEach(() => { server?.close(); });

    async function boot(service: BackupRunService): Promise<void> {
      invalidateAccess();
      await freshState();
      const setup = new SetupService();
      const app = express();
      app.use(express.json());
      app.use('/api/v1', requireSetupComplete(setup));
      app.use('/api/v1/setup', createSetupRouter(setup, undefined, undefined, service));
      app.use(errorHandler);
      server = app.listen(0);
      await new Promise<void>(resolve => server.once('listening', resolve));
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const code = (await setup.issueCode())!;
      token = (await setup.claimAdmin({ code, email: 'boss@example.test', password: 'correct horse battery' })).accessToken;
    }
    const run = (body?: unknown, auth: string | null = token) => fetch(`${url}/api/v1/setup/backup/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    it('answers 401 without a token and 403 for a user who is not an administrator', async () => {
      await boot(new BackupRunService({ get env() { return envFor(); } }));
      await db.query(`INSERT INTO users (email, password, is_active) VALUES ('m@example.test', $1, true)`, [await bcrypt.hash('correct horse battery', 4)]);
      await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u, roles r WHERE u.email = 'm@example.test' AND r.name = 'member'`);
      const member = (await new AuthService().login('m@example.test', 'correct horse battery')).accessToken;
      expect((await run(undefined, null)).status).toBe(401);
      expect((await run(undefined, member)).status).toBe(403);
      expect(existsSync(backupDir)).toBe(false); // nothing ran
    });

    it('is closed with 404 once the setup is complete', async () => {
      await boot(new BackupRunService({ get env() { return envFor(); } }));
      await db.query('UPDATE setup_state SET completed_at = now()');
      expect((await run()).status).toBe(404);
      expect(existsSync(backupDir)).toBe(false);
    });

    it('the path comes only from BACKUP_DIR, never from the request', async () => {
      const service = new BackupRunService({ get env() { return envFor(); } });
      await boot(service);
      expect((await run({}, null)).status).toBe(401);
      const elsewhere = join(work, 'elsewhere');
      const res = await run({ dir: elsewhere, BACKUP_DIR: elsewhere, file: '../evil', path: elsewhere });
      expect(res.status).toBe(200);
      const { data } = await res.json();
      expect(Object.keys(data).sort()).toEqual(['file', 'sameServer', 'sizeBytes']);
      expect(data.file).not.toContain('/');
      expect(existsSync(join(backupDir, data.file))).toBe(true);
      expect(existsSync(elsewhere)).toBe(false);
    });

    it('a second run while one is running is refused with the Romanian message, and the lock is released afterwards', async () => {
      const slow = fakeDump('sleep 1; echo dump > "${3#--file=}"');
      const service = new BackupRunService({ get env() { return { ...envFor(), PATH: slow }; } });
      await boot(service);
      const first = run();
      await new Promise(r => setTimeout(r, 300));
      const refused = await run();
      expect(refused.status).toBe(409);
      expect(JSON.stringify(await refused.json())).toContain(BACKUP_BUSY_MESSAGE);
      expect((await first).status).toBe(200);
      expect((await run()).status).toBe(200);
    }, 30000);
  });
});

describe('image configuration', () => {
  const read = (path: string) => readFileSync(join(__dirname, '../../..', path), 'utf8');

  it('writes into a subfolder and never changes the owner of the host backups folder', () => {
    expect(read('Dockerfile')).toContain('ENV BACKUP_DIR=/app/backups/install');
    const entrypoint = read('docker-entrypoint.sh');
    expect(entrypoint).toMatch(/BACKUP_DIR="\$\{BACKUP_DIR:-\/app\/backups\/install\}"/);
    expect(entrypoint).toContain('chown appuser:appgroup "$BACKUP_DIR"');
    expect(entrypoint).not.toMatch(/chown[^\n]*\/app\/backups(\s|$)/);
  });

  it('takes the PostgreSQL tools from the database image and sets no global library path', () => {
    const dockerfile = read('Dockerfile');
    const compose = readFileSync(join(__dirname, '../../../../docker-compose.prod.yml'), 'utf8');
    const image = /image:\s*(postgres:\S+)/.exec(compose)![1];
    expect(dockerfile).toContain(`FROM ${image} AS pgtools`);
    expect(dockerfile).toMatch(/^FROM node:24-alpine$/m);
    expect(dockerfile).not.toMatch(/^\s*ENV\s+LD_LIBRARY_PATH/m);
  });
});
