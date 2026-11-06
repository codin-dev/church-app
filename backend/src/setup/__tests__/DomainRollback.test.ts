import http from 'http';
import type { AddressInfo } from 'net';
import express from 'express';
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
import { config } from '../../config/env';
import { Kit, PREVIOUS, bootKit, failTransactionQueries } from './domainTestKit';
import { BUSY_MESSAGE, RESTORE_FAILED_MESSAGE, loadSavedDomain } from '../DomainService';
import { CaddyAdmin, buildCaddyConfig } from '../caddyAdmin';
import { probeHealth } from '../healthProbe';
import { INSTANCE_ID } from '../instance';

const pg = new ThrowawayPostgres();
let db: Kit['db'];
let caddy: Kit['caddy'];
let certificateReady: Kit['certificateReady'];
let makeService: Kit['makeService'];
let pending: Kit['pending'];
let savedDomain: Kit['savedDomain'];
let server: ReturnType<typeof express.application.listen> | undefined;

describe.skipIf(!binDir)('domain step rollback, probe and recovery', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    const k = await bootKit(pg);
    holder.pool = k.pool;
    ({ db, caddy, certificateReady, makeService, pending, savedDomain } = k);
  });
  afterEach(async () => {
    server?.close();
    await caddy.close();
    setSavedDomain(null);
  });

  it('a failed certificate restores the previous proxy config and the old address', async () => {
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('public_domain', 'vechi.exemplu.ro')`);
    await loadSavedDomain(caddy.url);
    certificateReady.mockResolvedValue(false);
    await expect(makeService().apply('nou.exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.loads).toHaveLength(2);
    expect(caddy.loads[1]).toBe(PREVIOUS);
    expect(certificateReady).toHaveBeenCalledTimes(4); // 90 s every 30 s, plus the first try
    expect(await savedDomain()).toBe('vechi.exemplu.ro');
    expect(config.publicUrl.frontendUrl).toBe('https://vechi.exemplu.ro');
  });

  it('restores the previous config when the health request throws', async () => {
    certificateReady.mockRejectedValue(new Error('certificate has expired'));
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.loads[caddy.loads.length - 1]).toBe(PREVIOUS);
    expect(await savedDomain()).toBeUndefined();
  });

  it('restores the previous config when Caddy refuses the new one', async () => {
    caddy.failLoadAt = 1;
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.loads).toHaveLength(2);
    expect(caddy.loads[1]).toBe(PREVIOUS);
    expect(certificateReady).not.toHaveBeenCalled();
    expect(await savedDomain()).toBeUndefined();
  });

  it('changes nothing when the current proxy config cannot be read', async () => {
    caddy.failRead = true;
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.loads).toHaveLength(0);
  });

  it('talks to the admin API without the headers Node fetch adds (the real one answers 403 to those)', async () => {
    expect((await fetch(`${caddy.url}/config/`)).status).toBe(403);
    expect(await new CaddyAdmin(caddy.url).readConfig()).toBe(PREVIOUS);
    await new CaddyAdmin(caddy.url).load('{}');
    expect(caddy.loads).toEqual(['{}']);
    await expect(new CaddyAdmin('http://127.0.0.1:1').readConfig()).rejects.toThrow();
  });

  it('routes /health exactly to the backend, before the other routes', () => {
    const route = buildCaddyConfig('exemplu.ro').apps as any;
    const [health, api, rest] = route.http.servers.srv0.routes[0].handle[0].routes;
    expect(health.match).toEqual([{ path: ['/health'] }]);
    expect(health.handle[0].upstreams).toEqual([{ dial: 'backend:3000' }]);
    expect(api.match).toEqual([{ path: ['/api/v1/*'] }]);
    expect(rest.match).toBeUndefined();
  });

  it('the certificate probe accepts only this server answering ok, without redirects', async () => {
    const answers: Record<string, () => { status: number; headers?: Record<string, string>; body: string }> = {
      '/ok': () => ({ status: 200, body: JSON.stringify({ status: 'ok', instanceId: INSTANCE_ID }) }),
      '/other': () => ({ status: 200, body: JSON.stringify({ status: 'ok', instanceId: 'someone-else' }) }),
      '/noid': () => ({ status: 200, body: JSON.stringify({ status: 'ok' }) }),
      '/html': () => ({ status: 200, body: '<html>hi</html>' }),
      '/notfound': () => ({ status: 404, body: '{}' }),
      '/redirect': () => ({ status: 302, headers: { Location: '/ok/health' }, body: '' }),
    };
    const probeServer = http.createServer((req, res) => {
      const prefix = '/' + (req.url ?? '').split('/')[1];
      const a = answers[prefix]?.() ?? { status: 404, body: '' };
      res.writeHead(a.status, { 'Content-Type': 'application/json', ...(a.headers ?? {}) });
      res.end(a.body);
    });
    await new Promise<void>(r => probeServer.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(probeServer.address() as AddressInfo).port}`;
    try {
      expect(await probeHealth(`${base}/ok`, 2000)).toBe(true);
      for (const bad of ['other', 'noid', 'html', 'notfound', 'redirect']) expect(await probeHealth(`${base}/${bad}`, 2000), bad).toBe(false);
      expect(await probeHealth('http://127.0.0.1:1', 500)).toBe(false);
    } finally {
      probeServer.close();
    }
  });

  it('the real /health route returns the instance id the probe compares', async () => {
    const healthRoutes = (await import('../../routes/health.routes')).default;
    const app = express();
    app.use('/', healthRoutes);
    const s = app.listen(0);
    await new Promise<void>(r => s.once('listening', r));
    try {
      expect(await probeHealth(`http://127.0.0.1:${(s.address() as AddressInfo).port}`, 2000)).toBe(true);
    } finally {
      s.close();
    }
  });

  it('stores the previous config before loading and clears it when done', async () => {
    await makeService().apply('exemplu.ro');
    expect(JSON.parse(caddy.pendingAtLoad[0]!)).toEqual({ previous: PREVIOUS, attemptedDomain: 'exemplu.ro' });
    expect(await pending()).toBeUndefined();
    certificateReady.mockResolvedValue(false);
    await expect(makeService().apply('altul.exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(await pending()).toBeUndefined();
  });

  it('a failure while saving the domain restores the proxy too', async () => {
    failTransactionQueries(holder.pool!, sql => sql.includes('ON CONFLICT'));
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    vi.restoreAllMocks();
    expect(caddy.loads[caddy.loads.length - 1]).toBe(PREVIOUS);
    expect(await savedDomain()).toBeUndefined();
    expect(await pending()).toBeUndefined();
  });

  it('saves the domain and removes the pending record in one transaction', async () => {
    failTransactionQueries(holder.pool!, sql => sql.startsWith('DELETE'));
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    vi.restoreAllMocks();
    expect(await savedDomain()).toBeUndefined(); // the domain insert was rolled back with the failed delete
    expect(caddy.loads[caddy.loads.length - 1]).toBe(PREVIOUS);
  });

  it('a failed restore says so, retries, and keeps the pending record', async () => {
    certificateReady.mockResolvedValue(false);
    caddy.failFrom = 2;
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 500, message: RESTORE_FAILED_MESSAGE });
    expect(caddy.loads).toHaveLength(4); // the new config, then three restore tries
    expect(JSON.parse((await pending())!)).toEqual({ previous: PREVIOUS, attemptedDomain: 'exemplu.ro' });
    expect(await savedDomain()).toBeUndefined();
  });

  it('a retry after a failed restore still rolls back to the original config', async () => {
    certificateReady.mockResolvedValue(false);
    caddy.failFrom = 2; // the new config loads, every restore is refused
    await expect(makeService().apply('a.exemplu.ro')).rejects.toMatchObject({ statusCode: 500 });
    const stuck = caddy.configBody;
    expect(stuck).not.toBe(PREVIOUS); // the proxy is left on the failed attempt
    caddy.failFrom = null;
    caddy.loads.length = 0;
    await expect(makeService().apply('b.exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.loads[caddy.loads.length - 1]).toBe(PREVIOUS);
    expect(caddy.configBody).toBe(PREVIOUS);
    expect(await pending()).toBeUndefined();
  });

  it('a stale record of a finished change is not mistaken for a failed attempt', async () => {
    await makeService().apply('a.exemplu.ro');
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('proxy_restore_pending', $1)`, [JSON.stringify({ previous: '{"apps":{"gone":true}}', attemptedDomain: 'a.exemplu.ro' })]);
    const good = caddy.configBody;
    certificateReady.mockResolvedValue(false);
    await expect(makeService().apply('b.exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.configBody).toBe(good); // rolled back to the good config, not to the stale record's
  });

  it('a restore that works on a later try is reported as a plain failure', async () => {
    certificateReady.mockResolvedValue(false);
    caddy.failLoadAt = 2;
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(caddy.loads).toHaveLength(3);
    expect(await pending()).toBeUndefined();
  });

  it('answers 409 to a second apply while one is running', async () => {
    let release!: (value: boolean) => void;
    certificateReady.mockImplementation(() => new Promise<boolean>(resolve => { release = resolve; }));
    const first = makeService().apply('exemplu.ro');
    await vi.waitFor(() => expect(certificateReady).toHaveBeenCalled());
    await expect(makeService().apply('altul.exemplu.ro')).rejects.toMatchObject({ statusCode: 409, message: BUSY_MESSAGE });
    release(true);
    await first;
    expect(caddy.loads).toHaveLength(1);
    await expect(makeService({ caddyAdminUrl: '' }).apply('altul.exemplu.ro')).resolves.toBeTruthy(); // the guard is released
  });
});
