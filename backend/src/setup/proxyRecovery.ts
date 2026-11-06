import { pool } from '../config/database';
import { config } from '../config/env';
import { PENDING_PROXY_KEY } from '../services/settingsKeys';
import { Logger } from '../utils/logger';
import { CaddyAdmin, servesDomain } from './caddyAdmin';
import { PUBLIC_DOMAIN_KEY } from './domainSettings';
import { DomainLock, acquireDomainLock } from './domainLock';

const logger = new Logger('ProxyRecovery');

export { PENDING_PROXY_KEY };
const RESTORE_ATTEMPTS = 3;
const RESTORE_RETRY_MS = 2000;
const RECOVERY_MAX_WAIT_MS = 5 * 60 * 1000;
const RECOVERY_MAX_DELAY_MS = 30000;

type Sleep = (ms: number) => Promise<void>;
/** unref'd, so a pending recovery never keeps a process alive */
const realSleep: Sleep = ms => new Promise(resolve => setTimeout(resolve, ms).unref());

/** What a domain change leaves behind until it finishes: the config to put back, and the domain it tried */
export interface PendingProxy {
  previous: string;
  attemptedDomain: string;
}

export async function storePending(pending: PendingProxy): Promise<void> {
  await pool.query(
    `INSERT INTO church_settings (setting_key, setting_value) VALUES ($1, $2)
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = $2, updated_at = CURRENT_TIMESTAMP`,
    [PENDING_PROXY_KEY, JSON.stringify(pending)]
  );
}

export async function clearPending(): Promise<void> {
  try {
    await pool.query('DELETE FROM church_settings WHERE setting_key = $1', [PENDING_PROXY_KEY]);
  } catch (error) {
    logger.error('Could not clear the pending proxy restore', error as Error);
  }
}

/** null when there is no record; 'invalid' when there is one this code cannot read */
export async function readPending(): Promise<PendingProxy | 'invalid' | null> {
  const result = await pool.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [PENDING_PROXY_KEY]);
  const raw: unknown = result.rows[0]?.setting_value;
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingProxy> | null;
    return parsed && typeof parsed.previous === 'string' && typeof parsed.attemptedDomain === 'string'
      ? { previous: parsed.previous, attemptedDomain: parsed.attemptedDomain }
      : 'invalid';
  } catch {
    return 'invalid';
  }
}

/** Loads the config back, a few tries. Returns whether it worked; never throws */
export async function restoreProxy(caddy: CaddyAdmin, previous: string, sleep: Sleep = realSleep): Promise<boolean> {
  for (let attempt = 1; attempt <= RESTORE_ATTEMPTS; attempt++) {
    try {
      await caddy.load(previous);
      return true;
    } catch (error) {
      logger.error('Could not restore the previous proxy config', error as Error);
      if (attempt < RESTORE_ATTEMPTS) await sleep(RESTORE_RETRY_MS);
    }
  }
  return false;
}

/** One pass. True when finished (or nothing to do); throws when it should be tried again later */
async function recoverOnce(adminUrl: string): Promise<boolean> {
  const pending = await readPending();
  if (pending === null) return true;
  if (pending === 'invalid') {
    logger.warn('The pending proxy record is unreadable and is cleared');
    await clearPending();
    return true;
  }
  if (!adminUrl) {
    logger.warn('A proxy restore is pending but CADDY_ADMIN_URL is not set');
    return true;
  }
  const saved = await pool.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [PUBLIC_DOMAIN_KEY]);
  if (saved.rows[0]?.setting_value === pending.attemptedDomain) {
    logger.info('The domain change had finished; the stale proxy record is cleared');
    await clearPending();
    return true;
  }
  const caddy = new CaddyAdmin(adminUrl);
  const text = await caddy.readConfig(); // throws while Caddy is down: tried again
  const running: unknown = JSON.parse(text); // an answer that is not JSON is not Caddy's config: throws, tried again
  if (!servesDomain(running, pending.attemptedDomain)) {
    logger.info('The proxy no longer serves the attempted domain; the stale record is cleared without restoring');
    await clearPending();
    return true;
  }
  await caddy.load(pending.previous);
  await clearPending();
  logger.info('An interrupted domain change was rolled back');
  return true;
}

/**
 * At startup: a domain step that a restart interrupted leaves the proxy on a config the database does not know.
 * Retries with backoff for several minutes (Caddy may start after the backend), then leaves a log line. Never throws.
 * Holds the domain lock until it is done, so a new domain change is refused (409) meanwhile; when a change holds it, recovery waits and tries again.
 */
export async function recoverPendingProxy(
  adminUrl: string = config.proxy.caddyAdminUrl,
  sleep: Sleep = realSleep,
  maxWaitMs: number = RECOVERY_MAX_WAIT_MS,
  now: () => number = Date.now
): Promise<void> {
  const deadline = now() + maxWaitMs; // a real deadline: the work of each pass counts, not only the sleeps
  let delay = 2000;
  let lock: DomainLock | null = null;
  try {
    for (;;) {
      try {
        // Held from the first time it is free until the recovery ends, so a new change is refused (409) meanwhile
        lock ??= await acquireDomainLock();
        if (!lock) logger.info('A domain change is running; proxy recovery waits');
        else if (await recoverOnce(adminUrl)) return;
      } catch (error) {
        logger.warn('Proxy recovery will be tried again', { reason: (error as Error).message });
      }
      const remaining = deadline - now();
      if (remaining <= 0) {
        logger.error('Proxy recovery gave up: the pending record is kept and tried again at the next start');
        return;
      }
      await sleep(Math.min(delay, remaining));
      delay = Math.min(delay * 2, RECOVERY_MAX_DELAY_MS);
    }
  } finally {
    await lock?.release();
  }
}
