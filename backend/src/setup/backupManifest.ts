import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pool } from '../config/database';
import { Logger } from '../utils/logger';

const logger = new Logger('backupManifest');

export interface BackupManifest {
  appVersion: string;
  /** Name of the newest applied migration; null when it could not be read */
  lastMigration: string | null;
  createdAt: string;
}

export interface ManifestFile {
  path: string;
  remove: () => void;
}

/** The newest applied migration. A backup is still worth having when this cannot be read, so a failure gives null */
async function readLastMigration(): Promise<string | null> {
  try {
    const result = await pool.query('SELECT name FROM pgmigrations ORDER BY id DESC LIMIT 1');
    return result.rows[0]?.name ?? null;
  } catch (error) {
    logger.warn('Could not read the last migration for the backup manifest', { reason: (error as Error).message });
    return null;
  }
}

export async function buildManifest(source: NodeJS.ProcessEnv): Promise<BackupManifest> {
  return {
    appVersion: source.APP_VERSION || 'unknown',
    lastMigration: await readLastMigration(),
    createdAt: new Date().toISOString(),
  };
}

/** Writes manifest.json to a private folder; the caller removes it on every path */
export async function writeManifestFile(source: NodeJS.ProcessEnv): Promise<ManifestFile> {
  const manifest = await buildManifest(source);
  const dir = mkdtempSync(join(tmpdir(), 'chapp-manifest-'));
  const remove = () => rmSync(dir, { recursive: true, force: true });
  try {
    const path = join(dir, 'manifest.json');
    writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
    return { path, remove };
  } catch (error) {
    remove();
    throw error;
  }
}
