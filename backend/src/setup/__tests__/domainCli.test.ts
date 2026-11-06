import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { publicUrlConfig, setSavedDomain } from '../../config/publicUrl';
import { Kit, PREVIOUS, bootKit, failTransactionQueries } from './domainTestKit';
import { CLEAR_FAILED_MESSAGE, DomainService, PROXY_FAILED_MESSAGE, RESTORE_FAILED_MESSAGE } from '../DomainService';
import { EXIT_ROLLBACK_FAILED, NOT_RUNNING_MESSAGE, RESTORE_FAILED_CLI_MESSAGE, WIZARD_OPEN_MESSAGE, fetchRunningAddress, fetchRunningInstanceId, runDomainClear, runDomainPreflight, runDomainSet, runDomainShow } from '../domainCli';
import { saveDomain } from '../domainSettings';
import { buildCaddyConfig } from '../caddyAdmin';
import { INSTANCE_ID } from '../instance';

const pg = new ThrowawayPostgres();
let db: Kit['db'];
let caddy: Kit['caddy'];
let makeService: Kit['makeService'];
let savedDomain: Kit['savedDomain'];
let kitPool: Kit['pool'];
const REMOTE_ID = 'instance-of-the-running-server';

const capture = () => {
  const lines: string[] = [];
  return { lines, out: (l: string) => lines.push(l), err: (l: string) => lines.push(l) };
};
const health = (instanceId: string) => vi.fn(async () => new Response(JSON.stringify({ status: 'ok', instanceId }), { status: 200 })) as unknown as typeof fetch;

describe.skipIf(!binDir)('domain command', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    const k = await bootKit(pg);
    holder.pool = k.pool;
    ({ db, caddy, makeService, savedDomain } = k);
    kitPool = k.pool;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await caddy.close();
    setSavedDomain(null);
    await db.end();
  });

  it("set compares the certificate check with the running server's instance id", async () => {
    // The command is another process: its own id is not the one /health answers with
    expect(REMOTE_ID).not.toBe(INSTANCE_ID);
    const matching = health(REMOTE_ID);
    const io = capture();
    const code = await runDomainSet('biserica.exemplu.ro', {
      ...io, caddyAdminUrl: caddy.url, isSetupComplete: async () => true,
      makeService: async () => new DomainService({ ...serviceDeps(), certificateReady: undefined, expectedInstanceId: REMOTE_ID, fetchImpl: matching }),
    });
    expect(code).toBe(0);
    expect(matching).toHaveBeenCalledWith('https://biserica.exemplu.ro/health', expect.anything());
    expect(await savedDomain()).toBe('biserica.exemplu.ro');

    // An answer from some other server is not this one: the change is rolled back
    const other = health('someone-elses-server');
    const failed = capture();
    expect(await runDomainSet('altul.exemplu.ro', {
      ...failed, caddyAdminUrl: caddy.url, isSetupComplete: async () => true,
      makeService: async () => new DomainService({ ...serviceDeps(), certificateReady: undefined, expectedInstanceId: REMOTE_ID, fetchImpl: other }),
    })).toBe(1);
    expect(failed.lines).toEqual([PROXY_FAILED_MESSAGE]);
    expect(await savedDomain()).toBe('biserica.exemplu.ro');
  });

  it('fetches the instance id of the running server over the local port', async () => {
    const server = http.createServer((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ status: 'ok', instanceId: REMOTE_ID })); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      expect(await fetchRunningInstanceId((server.address() as AddressInfo).port)).toBe(REMOTE_ID);
    } finally {
      server.close();
    }
    await expect(fetchRunningInstanceId(1)).rejects.toThrow(NOT_RUNNING_MESSAGE);
  });

  it('set refuses while the wizard is still open and points to it', async () => {
    const io = capture();
    const makeServiceSpy = vi.fn();
    const code = await runDomainSet('biserica.exemplu.ro', { ...io, caddyAdminUrl: caddy.url, isSetupComplete: async () => false, makeService: makeServiceSpy });
    expect(code).toBe(1);
    expect(io.lines).toEqual([WIZARD_OPEN_MESSAGE]);
    expect(makeServiceSpy).not.toHaveBeenCalled();
    expect(caddy.loads).toEqual([]);
    expect(await savedDomain()).toBeUndefined();
  });

  it('set and clear say plainly that the domain is managed elsewhere without a bundled proxy', async () => {
    const io = capture();
    const deps = { ...io, caddyAdminUrl: '', isSetupComplete: async () => true, makeService: vi.fn() };
    expect(await runDomainSet('biserica.exemplu.ro', deps)).toBe(1);
    expect(await runDomainClear(deps)).toBe(1);
    expect(io.lines.every(line => line.includes('Coolify'))).toBe(true);
    expect(deps.makeService).not.toHaveBeenCalled();
  });

  it('clear loads the base config and removes the saved domain', async () => {
    await saveDomain('biserica.exemplu.ro');
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('proxy_restore_pending', '{}')`);
    caddy.configBody = JSON.stringify(buildCaddyConfig('biserica.exemplu.ro', JSON.parse(PREVIOUS)));
    const io = capture();
    const code = await runDomainClear({ ...io, caddyAdminUrl: caddy.url, isSetupComplete: async () => true, makeService: async () => makeService() });
    expect(code).toBe(0);
    expect(caddy.loads).toHaveLength(1);
    const loaded = JSON.parse(caddy.loads[0]);
    expect(loaded.apps.http.servers.srv0.listen).toEqual([':80']);
    expect(JSON.stringify(loaded)).not.toContain('biserica.exemplu.ro');
    expect(loaded.admin).toEqual({ listen: '0.0.0.0:2019' }); // what the earlier config held is kept
    expect(await savedDomain()).toBeUndefined();
    expect((await db.query(`SELECT 1 FROM church_settings WHERE setting_key = 'proxy_restore_pending'`)).rowCount).toBe(0);
  });

  it('a failed clear keeps the saved domain and the running config', async () => {
    await saveDomain('biserica.exemplu.ro');
    const running = JSON.stringify(buildCaddyConfig('biserica.exemplu.ro', JSON.parse(PREVIOUS)));
    caddy.configBody = running;

    // The proxy refuses the base config
    caddy.failLoadAt = 1;
    const refused = capture();
    expect(await runDomainClear({ ...refused, caddyAdminUrl: caddy.url, isSetupComplete: async () => true, makeService: async () => makeService() })).toBe(1);
    expect(refused.lines).toEqual([CLEAR_FAILED_MESSAGE]);
    expect(await savedDomain()).toBe('biserica.exemplu.ro');
    expect(caddy.configBody).toBe(running);

    // The database refuses the removal after the proxy accepted: the earlier config is loaded back
    caddy.failLoadAt = null;
    caddy.loads.length = 0;
    failTransactionQueries(kitPool, sql => sql.startsWith('DELETE FROM church_settings'));
    const dbFail = capture();
    expect(await runDomainClear({ ...dbFail, caddyAdminUrl: caddy.url, isSetupComplete: async () => true, makeService: async () => makeService() })).toBe(1);
    expect(dbFail.lines).toEqual([CLEAR_FAILED_MESSAGE]);
    expect(await savedDomain()).toBe('biserica.exemplu.ro');
    expect(caddy.loads).toHaveLength(2);
    expect(caddy.loads[1]).toBe(running);
    expect(caddy.configBody).toBe(running);
  });

  it('a failed rollback exits with its own code and says to run set or clear again', async () => {
    caddy.failFrom = 1; // the change and every restore attempt fail
    const io = capture();
    const code = await runDomainSet('biserica.exemplu.ro', { ...io, caddyAdminUrl: caddy.url, isSetupComplete: async () => true, makeService: async () => makeService({ sleep: async () => undefined }) });
    expect(code).toBe(EXIT_ROLLBACK_FAILED);
    expect(io.lines).toEqual([RESTORE_FAILED_CLI_MESSAGE]);
    expect(RESTORE_FAILED_CLI_MESSAGE).not.toContain('administratorului');
    expect(RESTORE_FAILED_CLI_MESSAGE).toContain('manage.sh domain');
    expect(RESTORE_FAILED_CLI_MESSAGE).not.toBe(RESTORE_FAILED_MESSAGE);
  });

  it('preflight refuses an open wizard or a missing proxy before anything else', async () => {
    const base = { caddyAdminUrl: caddy.url, makeService: vi.fn() };
    const open = capture();
    expect(await runDomainPreflight('set', { ...base, ...open, isSetupComplete: async () => false })).toBe(1);
    expect(open.lines).toEqual([WIZARD_OPEN_MESSAGE]);
    const noProxy = capture();
    expect(await runDomainPreflight('clear', { ...base, caddyAdminUrl: '', ...noProxy, isSetupComplete: async () => true })).toBe(1);
    expect(noProxy.lines[0]).toContain('Coolify');
    const clearOpen = capture();
    expect(await runDomainPreflight('clear', { ...base, ...clearOpen, isSetupComplete: async () => false })).toBe(0); // clear is allowed with the wizard open
    expect(await runDomainPreflight('set', { ...base, ...capture(), isSetupComplete: async () => true })).toBe(0);
  });

  it('show warns only when the proxy and the saved domain really differ', async () => {
    const show = async (running: unknown, address: string | null = publicUrlConfig().frontendUrl) => {
      caddy.configBody = JSON.stringify(running);
      const io = capture();
      expect(await runDomainShow({ ...io, caddyAdminUrl: caddy.url, fetchRunningAddress: async () => address })).toBe(0);
      return io.lines.join('\n');
    };
    const base = JSON.parse(PREVIOUS);
    expect(await show(base)).not.toContain('Atenție'); // nothing saved, no host served: nothing to warn about
    expect(await show(buildCaddyConfig('ascuns.exemplu.ro', base))).toContain('Atenție'); // nothing saved but a host is served
    await saveDomain('biserica.exemplu.ro');
    expect(await show(buildCaddyConfig('biserica.exemplu.ro', base), publicUrlConfig().frontendUrl)).not.toContain('Atenție');
    expect(await show(buildCaddyConfig('altul.exemplu.ro', base))).toContain('Atenție'); // another host served
    expect(await show(base)).toContain('Atenție'); // saved, not served
  });

  it('show reports the running server address against the saved one and warns when they differ', async () => {
    await saveDomain('biserica.exemplu.ro');
    caddy.configBody = JSON.stringify(buildCaddyConfig('biserica.exemplu.ro', JSON.parse(PREVIOUS)));
    const run = async (address: string | null) => {
      const io = capture();
      await runDomainShow({ ...io, caddyAdminUrl: caddy.url, fetchRunningAddress: async () => address });
      return io.lines.join('\n');
    };
    const same = await run('https://biserica.exemplu.ro');
    expect(same).toContain('https://biserica.exemplu.ro');
    expect(same).not.toContain('manage.sh domain restart');
    const stale = await run('http://93.184.215.14');
    expect(stale).toContain('http://93.184.215.14');
    expect(stale).toContain('manage.sh domain restart');
    expect(await run(null)).toContain('nu răspunde');
  });

  it('reads the running server address from /health', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ status: 'ok', instanceId: 'x', address: 'https://biserica.exemplu.ro' }), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchRunningAddress(3000, fetchImpl)).toBe('https://biserica.exemplu.ro');
    expect(await fetchRunningAddress(3000, vi.fn(async () => { throw new Error('refused'); }) as unknown as typeof fetch)).toBeNull();
  });

  it('clear works for a saved domain whose proxy was never applied', async () => {
    await saveDomain('biserica.exemplu.ro'); // the proxy still runs the base config
    const io = capture();
    expect(await runDomainClear({ ...io, caddyAdminUrl: caddy.url, isSetupComplete: async () => true, makeService: async () => makeService() })).toBe(0);
    expect(await savedDomain()).toBeUndefined();
  });
});

// The kit's defaults without its certificateReady stub, so the service builds the real probe
function serviceDeps() {
  return { resolve4: async () => ['93.184.215.14'], serverIp: '93.184.215.14', caddyAdminUrl: currentCaddyUrl(), sleep: async () => undefined, now: (() => { let t = 0; return () => (t += 10000); })(), certificateWaitMs: 15000, pollIntervalMs: 1 };
}
function currentCaddyUrl(): string { return caddy.url; }
