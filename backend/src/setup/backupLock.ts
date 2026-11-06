import type { Pool, PoolClient } from 'pg';
import { Logger } from '../utils/logger';

const logger = new Logger('backupLock');

/** Arbitrary constant that names the backup lock in the database */
export const BACKUP_LOCK_KEY = 7301004201;

export interface BackupLock {
  release: () => Promise<void>;
}

/**
 * One backup at a time across every process that talks to this database (the server and the scheduled backup
 * command). The lock is a session-level advisory lock on a dedicated connection held for the whole run: the
 * database frees it when the connection goes away, so a killed process cannot leave it behind.
 * Returns null when another run holds it. Other failures are thrown.
 */
export async function acquireBackupLock(pool: Pick<Pool, 'connect'>): Promise<BackupLock | null> {
  const client: PoolClient = await pool.connect();
  // A dropped connection emits 'error' on the client; with no listener that would crash the process.
  // The database frees the lock with the connection, so logging is all that is needed.
  const onError = (error: Error) => logger.error('The backup lock connection failed', error);
  client.on('error', onError);
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [BACKUP_LOCK_KEY]);
    if (!rows[0]?.locked) {
      client.off('error', onError);
      client.release();
      return null;
    }
  } catch (error) {
    client.off('error', onError);
    client.release(true);
    throw error;
  }
  return {
    release: async () => {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [BACKUP_LOCK_KEY]);
        client.off('error', onError);
        client.release();
      } catch {
        // Closing the connection frees the lock as well
        client.off('error', onError);
        client.release(true);
      }
    },
  };
}
