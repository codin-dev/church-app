import { spawn } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { setSavedDomain } from '../../config/publicUrl';
import { Kit, PREVIOUS, bootKit } from './domainTestKit';
import { BUSY_MESSAGE } from '../DomainService';
import { DOMAIN_LOCK_KEY, acquireDomainLock } from '../domainLock';
import { BACKUP_LOCK_KEY } from '../backupLock';
import { recoverPendingProxy } from '../proxyRecovery';
import { buildCaddyConfig } from '../caddyAdmin';
import { saveDomain } from '../domainSettings';

const pg = new ThrowawayPostgres();
let k: Kit;

describe.skipIf(!binDir)('domain lock across processes', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => { k = await bootKit(pg); holder.pool = k.pool; });
  afterEach(async () => { await k.caddy.close(); setSavedDomain(null); });

  it('has its own key, not the backup key', () => {
    expect(DOMAIN_LOCK_KEY).not.toBe(BACKUP_LOCK_KEY);
  });

  it('apply and clear answer busy while another session holds the lock, and change nothing', async () => {
    const other = await pg.connect(k.db.database!);
    await other.query('SELECT pg_advisory_lock($1)', [DOMAIN_LOCK_KEY]);
    await expect(k.makeService().apply('biserica.exemplu.ro')).rejects.toMatchObject({ statusCode: 409, message: BUSY_MESSAGE });
    await expect(k.makeService().clear()).rejects.toMatchObject({ statusCode: 409, message: BUSY_MESSAGE });
    expect(k.caddy.loads).toEqual([]);
    await other.query('SELECT pg_advisory_unlock($1)', [DOMAIN_LOCK_KEY]);
    await expect(k.makeService().apply('biserica.exemplu.ro')).resolves.toMatchObject({ proxy: 'applied' });
  });

  it('a slow set in one process cannot overwrite a clear in another: the clear is refused while it runs', async () => {
    // The set waits for the certificate; the clear started meanwhile (a different pool, as another process would have) is busy
    let release: () => void = () => undefined;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const slowSet = k.makeService({ certificateReady: async () => { await gate; return true; } }).apply('biserica.exemplu.ro');
    await vi.waitFor(() => expect(k.caddy.loads.length).toBe(1));
    const { Pool } = await import('pg');
    const second = new Pool({ ...pg.connection, database: k.db.database!, max: 2 });
    const realPool = holder.pool;
    holder.pool = second;
    try {
      await expect(k.makeService().clear()).rejects.toMatchObject({ statusCode: 409 });
    } finally {
      holder.pool = realPool;
      await second.end();
    }
    release();
    await slowSet;
    expect(await k.savedDomain()).toBe('biserica.exemplu.ro');
  });

  it('recovery retries while the lock is busy and finishes once it is free', async () => {
    await saveDomain('biserica.exemplu.ro');
    await k.db.query(`DELETE FROM church_settings WHERE setting_key = 'public_domain'`);
    setSavedDomain(null);
    k.caddy.configBody = JSON.stringify(buildCaddyConfig('biserica.exemplu.ro', JSON.parse(PREVIOUS)));
    await k.db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('proxy_restore_pending', $1)`, [JSON.stringify({ previous: PREVIOUS, attemptedDomain: 'biserica.exemplu.ro' })]);
    const other = await pg.connect(k.db.database!);
    await other.query('SELECT pg_advisory_lock($1)', [DOMAIN_LOCK_KEY]);
    let sleeps = 0;
    const sleep = vi.fn(async () => { if (++sleeps === 2) await other.query('SELECT pg_advisory_unlock($1)', [DOMAIN_LOCK_KEY]); });
    await recoverPendingProxy(k.caddy.url, sleep, 600000);
    expect(sleeps).toBeGreaterThanOrEqual(2);
    expect(k.caddy.loads).toEqual([PREVIOUS]);
    expect(await k.pending()).toBeUndefined();
  });

  it('twelve processes at once: exactly one holds the domain lock and the others are refused', async () => {
    const work = mkdtempSync(join(tmpdir(), 'domain-lock-'));
    try {
      const { host, port, user } = pg.connection;
      const script = join(work, 'contender.ts');
      writeFileSync(script, `
        import { Pool } from 'pg';
        import { acquireDomainLock } from ${JSON.stringify(join(__dirname, '../domainLock'))};
        (async () => {
          const pool = new Pool({ host: ${JSON.stringify(host)}, port: ${port}, user: ${JSON.stringify(user)}, database: ${JSON.stringify(k.db.database)}, max: 2 });
          const lock = await acquireDomainLock(pool);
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
      const results = (await Promise.all(Array.from({ length: 12 }, run))).map(r => r.split('\n').pop());
      expect(results.filter(r => r === 'HOLD')).toHaveLength(1);
      expect(results.filter(r => r === 'BUSY')).toHaveLength(11);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    const again = await acquireDomainLock(holder.pool!); // free again after the holder ended
    expect(again).not.toBeNull();
    await again!.release();
  }, 120000);
});
