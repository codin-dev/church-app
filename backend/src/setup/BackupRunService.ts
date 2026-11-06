import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { stat } from 'fs/promises';
import { join } from 'path';
import { AppError, ConflictError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { writeSecretsFile } from './backupSecrets';
import { pool } from '../config/database';
import { acquireBackupLock } from './backupLock';
import { writeManifestFile } from './backupManifest';

const logger = new Logger('BackupRunService');

export const BACKUP_BUSY_MESSAGE = 'O copie de siguranță este deja în curs. Așteptați să se termine și încercați din nou.';
/** Exit code of the backup command when another run holds the lock (EX_TEMPFAIL); deploy/backup.sh reads it */
export const BACKUP_BUSY_EXIT_CODE = 75;
export const BACKUP_FAILED_MESSAGE = 'Copia de siguranță nu a putut fi creată. Cereți administratorului serverului să verifice jurnalele serverului.';

const TEN_MINUTES = 10 * 60 * 1000;
/** Scheduled backups of a large install may take long; the wizard's test backup keeps the ten minutes */
export const BACKUP_CLI_TIMEOUT_MS = 2 * 60 * 60 * 1000;
const FILE_NAME = /^chapp-(backup|preupdate)-\d{8}T\d{6}Z-[A-Za-z0-9]+\.tar\.gz$/;

export interface BackupRunResult {
  /** The archive's file name, inside the server's backup folder (no path) */
  file: string;
  sizeBytes: number;
  /** The archive stays on this server; copying it elsewhere is a separate step */
  sameServer: true;
}

export interface BackupRunOptions {
  timeoutMs?: number;
  /** Time between SIGTERM and SIGKILL of the script's process group */
  graceMs?: number;
  /** Overrides process.env for the script, for tests */
  env?: NodeJS.ProcessEnv;
  /** Name of the archive; chapp-preupdate for the copy made before an update (default chapp-backup) */
  namePrefix?: 'chapp-backup' | 'chapp-preupdate';
}

/** backend/scripts from source (src/setup); dist/scripts in the production image (dist/src/setup), where /app/scripts is a host mount */
function scriptPath(): string {
  const candidates = [join(__dirname, '../scripts/backup-install.sh'), join(__dirname, '../../scripts/backup-install.sh')];
  return candidates.find(existsSync) ?? candidates[0];
}

/** Process groups of running scripts. The scripts are detached, so a stop signal sent to the server does not reach them by itself */
const activeGroups = new Set<number>();
let stopHandlerInstalled = false;

function installStopHandler(): void {
  if (stopHandlerInstalled) return;
  stopHandlerInstalled = true;
  const onStop = (signal: NodeJS.Signals) => {
    for (const group of activeGroups) { try { process.kill(-group, 'SIGTERM'); } catch { /* already gone */ } }
    // Without another handler the default (end the process) would have happened, so do it, once the scripts cleaned up or after 3 s
    if (process.listenerCount(signal) > 1) return;
    const started = Date.now();
    setInterval(() => {
      if (activeGroups.size === 0 || Date.now() - started > 3000) process.exit(signal === 'SIGINT' ? 130 : 143);
    }, 50);
  };
  process.on('SIGTERM', onStop);
  process.on('SIGINT', onStop);
}

export class BackupRunService {
  constructor(private readonly options: BackupRunOptions = {}) {}

  /** Everything the script needs comes from the server's own environment; nothing from the request */
  private childEnv(secretsFile: string | undefined, manifestFile: string | undefined): { env: NodeJS.ProcessEnv; backupDir: string; secrets: string[] } {
    const source = this.options.env ?? process.env;
    const backupDir = source.BACKUP_DIR || '/app/backups/install';
    const env: NodeJS.ProcessEnv = {
      PATH: source.PATH,
      PGHOST: source.DB_HOST || 'localhost',
      PGPORT: source.DB_PORT || '5432',
      PGDATABASE: source.DB_NAME || 'church_db',
      PGUSER: source.DB_USER || 'postgres',
      BACKUP_DIR: backupDir,
    };
    if (source.DB_PASSWORD) env.PGPASSWORD = source.DB_PASSWORD;
    if (source.UPLOADS_DIR) env.UPLOADS_DIR = source.UPLOADS_DIR;
    if (source.PG_TOOLS_DIR) env.PG_TOOLS_DIR = source.PG_TOOLS_DIR;
    if (this.options.namePrefix) env.BACKUP_NAME_PREFIX = this.options.namePrefix;
    if (secretsFile) env.SECRETS_FILE = secretsFile;
    if (manifestFile) env.MANIFEST_FILE = manifestFile;
    // The values to keep out of logs: longer than a few characters, so a short value cannot blank out ordinary text
    const secrets = Object.keys(source).filter(k => /SECRET|PASSWORD|KEY|TOKEN|SID/.test(k)).map(k => source[k] ?? '').filter(v => v.length >= 6);
    return { env, backupDir, secrets };
  }

  async run(): Promise<BackupRunResult> {
    let lock: Awaited<ReturnType<typeof acquireBackupLock>>;
    try {
      lock = await acquireBackupLock(pool);
    } catch (error) {
      throw this.fail(error, []);
    }
    if (!lock) throw new ConflictError(BACKUP_BUSY_MESSAGE);
    try {
      return await this.execute();
    } finally {
      await lock.release();
    }
  }

  private async execute(): Promise<BackupRunResult> {
    const source = this.options.env ?? process.env;
    let generated: ReturnType<typeof writeSecretsFile> = null;
    let manifest: Awaited<ReturnType<typeof writeManifestFile>> | null = null;
    try {
      manifest = await writeManifestFile(source);
      // An explicit SECRETS_FILE wins over the file made from the environment
      if (!source.SECRETS_FILE) generated = writeSecretsFile(source);
      const { env, backupDir, secrets } = this.childEnv(source.SECRETS_FILE || generated?.path, manifest.path);
      let stdout: string;
      try {
        stdout = await this.runScript(env);
      } catch (error) {
        throw this.fail(error, secrets);
      }
      const file = stdout.trim().split('\n').pop() ?? '';
      if (!FILE_NAME.test(file)) throw this.fail(new Error('The backup script returned an unexpected file name'), secrets);
      try {
        const { size } = await stat(join(backupDir, file));
        return { file, sizeBytes: size, sameServer: true };
      } catch (error) {
        throw this.fail(error, secrets);
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw this.fail(error, []);
    } finally {
      generated?.remove();
      manifest?.remove();
    }
  }

  /**
   * The script runs as the leader of its own process group. At the deadline the whole group gets SIGTERM,
   * then SIGKILL after the grace period, and the run is over at that point whatever the script does.
   */
  private runScript(env: NodeJS.ProcessEnv): Promise<string> {
    const timeoutMs = this.options.timeoutMs ?? TEN_MINUTES;
    const graceMs = this.options.graceMs ?? 5000;
    return new Promise<string>((resolve, reject) => {
      const child = spawn(scriptPath(), [], { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      activeGroups.add(child.pid!);
      installStopHandler();
      let out = '';
      let err = '';
      let settled = false;
      const timers: NodeJS.Timeout[] = [];
      const signalGroup = (signal: NodeJS.Signals) => {
        try { process.kill(-child.pid!, signal); } catch { /* already gone */ }
      };
      const finish = (error: Error | null) => {
        if (settled) return;
        settled = true;
        activeGroups.delete(child.pid!);
        timers.forEach(clearTimeout);
        if (error) reject(Object.assign(error, { detail: err.slice(0, 2000) }));
        else resolve(out);
      };
      child.stdout.on('data', chunk => { if (out.length < 65536) out += chunk; });
      child.stderr.on('data', chunk => { if (err.length < 65536) err += chunk; });
      child.on('error', error => finish(error));
      child.on('close', code => finish(code === 0 ? null : new Error(`The backup script exited with code ${code}`)));
      timers.push(setTimeout(() => {
        signalGroup('SIGTERM');
        timers.push(setTimeout(() => {
          signalGroup('SIGKILL');
          finish(Object.assign(new Error('The backup script timed out'), { killed: true }));
        }, graceMs));
      }, timeoutMs));
    });
  }

  /** Detail goes to the server log (without any secret value); the caller only gets the Romanian message */
  private fail(error: unknown, secrets: string[]): AppError {
    const scrub = (text: string) => secrets.reduce((acc, secret) => acc.split(secret).join('***'), text);
    const detail = scrub(String((error as { detail?: string }).detail ?? ''));
    const cause = new Error(scrub((error as Error).message));
    logger.error('Test backup failed', cause, { detail, killed: (error as { killed?: boolean }).killed === true });
    return new AppError(500, BACKUP_FAILED_MESSAGE);
  }
}
