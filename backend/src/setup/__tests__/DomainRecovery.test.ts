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
import { errorHandler } from '../../middleware/errorHandler';
import settingsRoutes from '../../routes/settings.routes';
import { BUSY_MESSAGE } from '../DomainService';
import { buildCaddyConfig } from '../caddyAdmin';
import { recoverPendingProxy } from '../proxyRecovery';
import { Kit, PREVIOUS, bootKit } from './domainTestKit';

const pg = new ThrowawayPostgres();
let db: Kit['db'];
let setup: Kit['setup'];
let caddy: Kit['caddy'];
let sleep: Kit['sleep'];
let clock: Kit['clock'];
let makeService: Kit['makeService'];
let pending: Kit['pending'];
let server: ReturnType<typeof express.application.listen> | undefined;

const putPending = (previous: string, attemptedDomain: string) =>
  db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('proxy_restore_pending', $1)
            ON CONFLICT (setting_key) DO UPDATE SET setting_value = $1`, [JSON.stringify({ previous, attemptedDomain })]);
const running = (domain: string) => { caddy.configBody = JSON.stringify(buildCaddyConfig(domain, JSON.parse(PREVIOUS))); };

describe.skipIf(!binDir)('startup recovery of an interrupted domain step', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    const k = await bootKit(pg);
    holder.pool = k.pool;
    ({ db, setup, caddy, sleep, clock, makeService, pending } = k);
  });
  afterEach(async () => {
    server?.close();
    server = undefined;
    await caddy.close();
    setSavedDomain(null);
  });

  it('restores the previous config when the proxy still serves the attempted domain', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    running('nou.exemplu.ro');
    await recoverPendingProxy(caddy.url, sleep as never);
    expect(caddy.loads).toEqual([PREVIOUS]);
    expect(await pending()).toBeUndefined();
  });

  it('only clears a stale record when the domain was saved after all', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('public_domain', 'nou.exemplu.ro')`);
    running('nou.exemplu.ro');
    await recoverPendingProxy(caddy.url, sleep as never);
    expect(caddy.loads).toEqual([]);
    expect(await pending()).toBeUndefined();
  });

  it('does not overwrite a config that was repaired by hand since', async () => {
    await putPending('{"apps":{"stale":true}}', 'nou.exemplu.ro');
    running('reparat.exemplu.ro');
    await recoverPendingProxy(caddy.url, sleep as never);
    expect(caddy.loads).toEqual([]);
    expect(await pending()).toBeUndefined();
  });

  it('clears a record it cannot read', async () => {
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('proxy_restore_pending', 'not json')`);
    await recoverPendingProxy(caddy.url, sleep as never);
    expect(caddy.loads).toEqual([]);
    expect(await pending()).toBeUndefined();
  });

  it('waits with growing pauses while Caddy is down, then gives up and keeps the record', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    await expect(recoverPendingProxy('http://127.0.0.1:1', sleep as never, 62000, () => clock.t)).resolves.toBeUndefined();
    expect(sleep.mock.calls.map(call => call[0])).toEqual([2000, 4000, 8000, 16000, 30000, 2000]);
    expect(await pending()).not.toBeUndefined();
  });

  it('counts the time of each pass, not only the pauses', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    let t = 0;
    await recoverPendingProxy('http://127.0.0.1:1', sleep as never, 60000, () => (t += 40000)); // every look at the clock is 40 s later
    expect(sleep.mock.calls.length).toBeLessThanOrEqual(1);
    expect(await pending()).not.toBeUndefined();
  });

  it('treats an answer that is not JSON as Caddy not being ready: tried again, record kept', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    caddy.configBody = '<html>starting</html>';
    sleep.mockImplementationOnce(async () => { running('nou.exemplu.ro'); });
    await recoverPendingProxy(caddy.url, sleep as never, 60000, () => clock.t);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(caddy.loads).toEqual([PREVIOUS]); // restored only once a real config was readable
    expect(await pending()).toBeUndefined();
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    caddy.configBody = 'still not json';
    await recoverPendingProxy(caddy.url, sleep as never, 5000, () => clock.t);
    expect(await pending()).not.toBeUndefined(); // gave up without clearing
  });

  it('succeeds when Caddy comes up later', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    running('nou.exemplu.ro');
    caddy.failRead = true;
    sleep.mockImplementationOnce(async () => { caddy.failRead = false; });
    await recoverPendingProxy(caddy.url, sleep as never);
    expect(caddy.loads).toEqual([PREVIOUS]);
    expect(await pending()).toBeUndefined();
  });

  it('retries a refused load', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    running('nou.exemplu.ro');
    caddy.failLoadAt = 1;
    await recoverPendingProxy(caddy.url, sleep as never);
    expect(caddy.loads).toHaveLength(2);
    expect(await pending()).toBeUndefined();
  });

  it('holds the domain lock: apply answers 409 meanwhile, and works again afterwards', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    let wake!: () => void;
    const blocked = new Promise<void>(resolve => { wake = resolve; });
    const recovery = recoverPendingProxy('http://127.0.0.1:1', (async () => { await blocked; }) as never, 1000);
    await vi.waitFor(() => expect(1).toBe(1));
    await new Promise(resolve => setTimeout(resolve, 50));
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 409, message: BUSY_MESSAGE });
    expect(caddy.loads).toHaveLength(0);
    wake();
    await recovery;
    await expect(makeService().apply('exemplu.ro')).resolves.toMatchObject({ proxy: 'applied' });
  });

  it('is not readable through GET /settings, while public_domain is', async () => {
    await putPending(PREVIOUS, 'nou.exemplu.ro');
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('public_domain', 'exemplu.ro')`);
    const code = (await setup.issueCode())!;
    const { accessToken } = await setup.claimAdmin({ code, email: 'boss@example.test', password: 'correct horse battery' });
    const app = express();
    app.use('/settings', settingsRoutes);
    app.use(errorHandler);
    server = app.listen(0);
    await new Promise<void>(resolve => server!.once('listening', resolve));
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/settings`, { headers: { Authorization: `Bearer ${accessToken}` } });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain('proxy_restore_pending');
    expect(text).not.toContain('nou.exemplu.ro');
    expect(JSON.parse(text).data.public_domain).toBe('exemplu.ro');
  });
});
