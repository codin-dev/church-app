import http from 'http';
import type { AddressInfo } from 'net';
import type { Client } from 'pg';
import { vi } from 'vitest';
import type { ThrowawayPostgres } from '../../test/throwawayPostgres';
import { invalidateAccess } from '../../access/accessCache';
import { setSavedDomain } from '../../config/publicUrl';
import { DomainService } from '../DomainService';
import { SetupService } from '../SetupService';

export const SERVER_IP = '93.184.215.14';
export const PREVIOUS = '{"admin":{"listen":"0.0.0.0:2019"},"apps":{"http":{"servers":{"old":{"listen":[":80"]}}}}}';

export interface FakeCaddy {
  url: string;
  loads: string[];
  failLoadAt: number | null;
  failFrom: number | null;
  pendingAtLoad: (string | undefined)[];
  configBody: string;
  failRead: boolean;
  close: () => Promise<void>;
}

/** Like the real admin API: any request that carries Sec-Fetch-Mode (every Node fetch) is answered 403 */
export async function startFakeCaddy(getDb: () => Client): Promise<FakeCaddy> {
  const fake = { loads: [] as string[], pendingAtLoad: [] as (string | undefined)[], failLoadAt: null as number | null, failFrom: null as number | null, configBody: PREVIOUS, failRead: false } as FakeCaddy;
  const server = http.createServer((req, res) => {
    if (req.headers['sec-fetch-mode'] !== undefined) {
      res.statusCode = 403;
      res.end('client is not allowed to access from origin');
      return;
    }
    if (req.method === 'GET' && req.url === '/config/') {
      res.statusCode = fake.failRead ? 500 : 200;
      res.end(fake.configBody);
      return;
    }
    if (req.method === 'POST' && req.url === '/load') {
      let body = '';
      req.on('data', chunk => (body += chunk));
      req.on('end', async () => {
        fake.loads.push(body);
        fake.pendingAtLoad.push((await getDb().query(`SELECT setting_value FROM church_settings WHERE setting_key = 'proxy_restore_pending'`)).rows[0]?.setting_value);
        const fail = fake.failLoadAt === fake.loads.length || (fake.failFrom !== null && fake.loads.length >= fake.failFrom);
        res.statusCode = fail ? 500 : 200;
        if (!fail) fake.configBody = body; // a loaded config becomes the running one
        res.end();
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.close = () => new Promise<void>(resolve => server.close(() => resolve()));
  return fake;
}

/** A fresh database, a fake Caddy and injectable DNS, certificate and clock, for one test */
export async function bootKit(pg: ThrowawayPostgres) {
  invalidateAccess();
  const fresh = await pg.freshDb();
  const db = fresh.db;
  const setup = new SetupService();
  const caddy = await startFakeCaddy(() => db);
  const resolve4 = vi.fn(async (_host: string) => [SERVER_IP]);
  const certificateReady = vi.fn(async (_host: string, _timeoutMs: number) => true);
  const clock = { t: 0 };
  const sleep = vi.fn(async (ms: number) => { clock.t += ms; });
  setSavedDomain(null);
  const makeService = (extra: Record<string, unknown> = {}) =>
    new DomainService({
      resolve4, serverIp: SERVER_IP, caddyAdminUrl: caddy.url, certificateReady, sleep, now: () => clock.t,
      certificateWaitMs: 90000, pollIntervalMs: 30000, ...extra,
    });
  const value = async (key: string) => (await db.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [key])).rows[0]?.setting_value as string | undefined;
  return { db, pool: fresh.pool, setup, caddy, resolve4, certificateReady, clock, sleep, makeService, pending: () => value('proxy_restore_pending'), savedDomain: () => value('public_domain') };
}
export type Kit = Awaited<ReturnType<typeof bootKit>>;

/**
 * Makes queries run through pool.connect() fail when `shouldFail(sql)`. A proxy, so the pooled client itself is
 * never altered. Pool.query connects with a callback; that path is passed through untouched.
 */
export function failTransactionQueries(pool: import('pg').Pool, shouldFail: (sql: string) => boolean): void {
  const real = pool.connect.bind(pool) as (...a: unknown[]) => Promise<import('pg').PoolClient>;
  vi.spyOn(pool, 'connect').mockImplementation((async (...args: unknown[]) => {
    if (args.length) return real(...args);
    const client = await real();
    return new Proxy(client, {
      get: (target, key) => {
        if (key === 'query') return (sql: unknown, ...rest: unknown[]) =>
          shouldFail(String(sql)) ? Promise.reject(new Error('simulated database failure')) : (target.query as (...a: unknown[]) => unknown)(sql, ...rest);
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }) as never);
}
