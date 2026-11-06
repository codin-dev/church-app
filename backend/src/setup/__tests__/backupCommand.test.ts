import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { BACKUP_LOCK_KEY } from '../backupLock';
import { BACKUP_BUSY_EXIT_CODE } from '../BackupRunService';

const pg = new ThrowawayPostgres();
let work: string;

/** The command a scheduler runs inside the container: no terminal, nothing on stdin */
function runCommand(args: string[], dbName: string, backupDir: string) {
  const { host, port, user } = pg.connection;
  return spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only', join(__dirname, '../../../scripts/backup-run.ts'), ...args], {
    cwd: join(__dirname, '../../..'),
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    env: {
      PATH: `${binDir}:${process.env.PATH}`, NODE_PATH: join(__dirname, '../../../node_modules'),
      DB_HOST: host, DB_PORT: String(port), DB_USER: user, DB_NAME: dbName,
      BACKUP_DIR: backupDir, UPLOADS_DIR: join(work, 'uploads'),
    },
  });
}

describe.skipIf(!binDir)('the scheduled backup command', () => {
  beforeAll(async () => {
    await pg.start('084');
    work = mkdtempSync(join(tmpdir(), 'chapp-backup-cmd-'));
    mkdirSync(join(work, 'uploads'), { recursive: true });
    writeFileSync(join(work, 'uploads', 'a.txt'), 'hello');
  }, 120000);
  afterAll(async () => { await pg.stop(); rmSync(work, { recursive: true, force: true }); });

  it('a backup runs from a scheduled command with no terminal and prints where it went', async () => {
    const fresh = await pg.freshDb();
    const dir = join(work, 'out');
    const result = runCommand([], fresh.db.database!, dir);
    await fresh.pool.end();
    expect(result.status, result.stderr).toBe(0);
    const file = readdirSync(dir).find(name => name.endsWith('.tar.gz'))!;
    // The last line of stdout stays the file name (backup.sh reads it); the full place is told too
    expect(result.stdout.trim().split('\n').pop()).toBe(file);
    expect(result.stderr).toContain(join(dir, file));
  }, 120000);

  it('exits with its own code when another backup holds the database lock, so backup.sh can say so', async () => {
    const fresh = await pg.freshDb();
    await fresh.db.query('SELECT pg_advisory_lock($1)', [BACKUP_LOCK_KEY]);
    const dir = join(work, 'busy');
    const result = runCommand([], fresh.db.database!, dir);
    await fresh.db.query('SELECT pg_advisory_unlock($1)', [BACKUP_LOCK_KEY]);
    await fresh.pool.end();
    expect(BACKUP_BUSY_EXIT_CODE).toBe(75);
    expect(result.status, result.stderr).toBe(BACKUP_BUSY_EXIT_CODE);
    expect(result.stderr).toContain('deja în curs');
  }, 120000);
});
