import type { Pool, PoolClient } from 'pg';
import { pool as appPool } from '../config/database';
import { Logger } from '../utils/logger';

const logger = new Logger('domainLock');

/** Arbitrary constant that names the domain lock in the database (not the backup key) */
export const DOMAIN_LOCK_KEY = 7301004202;

export interface DomainLock {
  release: () => Promise<void>;
}

/**
 * One domain change or proxy recovery at a time across every process that talks to this database (the server
 * and the manage.sh domain command). Same pattern as the backup lock: a session-level advisory lock on a dedicated
 * connection held for the whole operation, freed by the database when the connection goes away.
 * Returns null when another operation holds it. Other failures are thrown.
 */
export async function acquireDomainLock(pool: Pick<Pool, 'connect'> = appPool): Promise<DomainLock | null> {
  const client: PoolClient = await pool.connect();
  const onError = (error: Error) => logger.error('The domain lock connection failed', error);
  client.on('error', onError);
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [DOMAIN_LOCK_KEY]);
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
        await client.query('SELECT pg_advisory_unlock($1)', [DOMAIN_LOCK_KEY]);
        client.off('error', onError);
        client.release();
      } catch {
        client.off('error', onError);
        client.release(true); // closing the connection frees the lock as well
      }
    },
  };
}
