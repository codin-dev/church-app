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
import { setSavedDomain, publicUrlConfig } from '../../config/publicUrl';
import { config } from '../../config/env';
import { Logger } from '../../utils/logger';
import { Kit, SERVER_IP, bootKit } from './domainTestKit';
import { DNS_MISMATCH_MESSAGE, PRIVATE_ADDRESS_MESSAGE, loadSavedDomain } from '../DomainService';
import { createSetupRouter } from '../setup.routes';
import { requireSetupComplete } from '../../middleware/requireSetupComplete';
import { errorHandler } from '../../middleware/errorHandler';
import { parsePublicHostname } from '../hostname';
import { validateSettingsUpdate } from '../../services/settingsKeys';

const pg = new ThrowawayPostgres();
let db: Kit['db'];
let setup: Kit['setup'];
let caddy: Kit['caddy'];
let resolve4: Kit['resolve4'];
let certificateReady: Kit['certificateReady'];
let sleep: Kit['sleep'];
let clock: Kit['clock'];
let makeService: Kit['makeService'];
let pending: Kit['pending'];
let savedDomain: Kit['savedDomain'];
let server: ReturnType<typeof express.application.listen>;
let url: string;
let token: string;

describe.skipIf(!binDir)('domain and HTTPS step', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  beforeEach(async () => {
    const k = await bootKit(pg);
    holder.pool = k.pool;
    ({ db, setup, caddy, resolve4, certificateReady, sleep, clock, makeService, pending, savedDomain } = k);
  });
  afterEach(async () => {
    server?.close();
    await caddy.close();
    setSavedDomain(null);
  });

  it('refuses an IP, a URL, localhost, an internal name and anything that is not a hostname', async () => {
    const bad = [
      '1.2.3.4', '127.0.0.1', '2130706433', '0x7f.0.0.1', '127.1', '[::1]', '::1', '2001:db8::1', 'https://exemplu.ro', 'exemplu.ro/path',
      'exemplu.ro:8080', 'localhost', 'app.localhost', 'printer.local', 'db.internal', 'nas.lan', 'exemplu', 'exemplu.ro.', '.exemplu.ro',
      'exe mplu.ro', '*.exemplu.ro', 'exemplu..ro', '-a.exemplu.ro', `${'a'.repeat(64)}.ro`, `${'a.'.repeat(130)}ro`, '', 'é.ro', 'a@b.ro',
      ['exemplu.ro'], { host: 'exemplu.ro' }, null, 42,
    ];
    const service = makeService();
    for (const input of bad) {
      await expect(service.check(input), JSON.stringify(input)).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(resolve4).not.toHaveBeenCalled();
    expect(parsePublicHostname('  Biserica.Exemplu.RO ')).toBe('biserica.exemplu.ro');
  });

  it('reports a mismatch against SERVER_PUBLIC_IP', async () => {
    resolve4.mockResolvedValue(['8.8.4.4']);
    expect(await makeService().check('Exemplu.ro')).toEqual({ resolves: ['8.8.4.4'], matchesServer: false });
    expect(resolve4).toHaveBeenCalledWith('exemplu.ro');
    resolve4.mockResolvedValue(['8.8.4.4', SERVER_IP]);
    expect((await makeService().check('exemplu.ro')).matchesServer).toBe(true);
  });

  it('reports matchesServer null when the server IP is unknown', async () => {
    expect(await makeService({ serverIp: '' }).check('exemplu.ro')).toEqual({ resolves: [SERVER_IP], matchesServer: null });
  });

  it('treats a name without records as resolving to nothing', async () => {
    resolve4.mockRejectedValue(Object.assign(new Error('nope'), { code: 'ENOTFOUND' }));
    expect(await makeService().check('exemplu.ro')).toEqual({ resolves: [], matchesServer: false });
    resolve4.mockRejectedValue(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }));
    await expect(makeService().check('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
  });

  it('apply is refused while DNS does not match', async () => {
    resolve4.mockResolvedValue(['8.8.4.4']);
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 409, message: DNS_MISMATCH_MESSAGE });
    resolve4.mockResolvedValue([]);
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 409 });
    expect(caddy.loads).toHaveLength(0);
    expect(await savedDomain()).toBeUndefined();
  });

  it('apply checks the DNS itself and does not trust an earlier check', async () => {
    const service = makeService();
    await service.check('exemplu.ro');
    resolve4.mockResolvedValue(['8.8.4.4']);
    await expect(service.apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('loads a Caddy config built from the domain and saves it once the certificate answers', async () => {
    const result = await makeService().apply('Exemplu.RO');
    expect(result).toEqual({ proxy: 'applied', certificate: true, url: 'https://exemplu.ro' });
    expect(caddy.loads).toHaveLength(1);
    const loaded = JSON.parse(caddy.loads[0]);
    expect(loaded.admin).toEqual({ listen: '0.0.0.0:2019' }); // the previous admin settings survive
    const route = loaded.apps.http.servers.srv0.routes[0];
    expect(route.match).toEqual([{ host: ['exemplu.ro'] }]);
    const [health, api, rest] = route.handle[0].routes;
    expect(health.match).toEqual([{ path: ['/health'] }]);
    expect(api.match).toEqual([{ path: ['/api/v1/*'] }]);
    expect(api.handle[0].upstreams).toEqual([{ dial: 'backend:3000' }]);
    expect(rest.match).toBeUndefined();
    expect(rest.handle[0].upstreams).toEqual([{ dial: 'frontend:3001' }]);
    expect(certificateReady).toHaveBeenCalledWith('exemplu.ro', expect.any(Number));
    expect(await savedDomain()).toBe('exemplu.ro');
  });

  it('keeps polling for the certificate with short injected timers', async () => {
    certificateReady.mockRejectedValueOnce(new Error('tls')).mockResolvedValueOnce(false).mockResolvedValue(true);
    expect((await makeService().apply('exemplu.ro')).certificate).toBe(true);
    expect(certificateReady).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(30000);
  });

  it('without CADDY_ADMIN_URL it answers not_configured and saves nothing: the address is set where the proxy is', async () => {
    const result = await makeService({ caddyAdminUrl: '' }).apply('exemplu.ro');
    expect(result).toEqual({ proxy: 'not_configured', certificate: false, url: 'https://exemplu.ro' });
    expect(caddy.loads).toHaveLength(0);
    expect(await savedDomain()).toBeUndefined();
  });

  it('without CADDY_ADMIN_URL a domain saved earlier is ignored at startup and PUBLIC_URL stays the address', async () => {
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('public_domain', 'vechi.exemplu.ro')`);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    expect(await loadSavedDomain('')).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('public_domain'));
    warn.mockRestore();
    expect(publicUrlConfig({ PUBLIC_URL: 'https://nou.exemplu.ro' }).frontendUrl).toBe('https://nou.exemplu.ro');
  });

  it('with a proxy admin the saved domain still wins over PUBLIC_URL (the plain compose is unchanged)', async () => {
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('public_domain', 'vechi.exemplu.ro')`);
    expect(await loadSavedDomain('http://caddy-admin:2019')).toBe('vechi.exemplu.ro');
    expect(publicUrlConfig({ PUBLIC_URL: 'http://203.0.113.9' }).frontendUrl).toBe('https://vechi.exemplu.ro');
  });

  it('config.publicUrl follows the saved domain without a restart', async () => {
    const before = config.publicUrl.frontendUrl;
    await makeService().apply('exemplu.ro');
    expect(before).not.toBe('https://exemplu.ro');
    expect(config.publicUrl.frontendUrl).toBe('https://exemplu.ro');
    // A local .env may set explicit overrides, so compare with the derivation instead of fixed values
    expect(config.email.from).toBe(publicUrlConfig().emailFrom);
    expect(config.webPush.subject).toBe(publicUrlConfig().vapidSubject);
  });

  it('a saved domain survives a restart', async () => {
    await makeService().apply('exemplu.ro');
    setSavedDomain(null); // a new process starts without it
    expect(config.publicUrl.frontendUrl).not.toBe('https://exemplu.ro');
    expect(await loadSavedDomain(caddy.url)).toBe('exemplu.ro');
    expect(config.publicUrl.frontendUrl).toBe('https://exemplu.ro');
  });

  it('ignores a stored value that is not a hostname', async () => {
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('public_domain', '10.0.0.1')`);
    expect(await loadSavedDomain(caddy.url)).toBeNull();
  });

  it('is not writable through PUT /settings, and is read with the other settings', async () => {
    expect(() => validateSettingsUpdate({ public_domain: 'exemplu.ro' })).toThrow('nu poate fi modificată');
    await makeService().apply('exemplu.ro');
    const { SettingsService } = await import('../../services/SettingsService');
    expect((await new SettingsService().getSettings()).public_domain).toBe('exemplu.ro');
  });

  it('refuses private, loopback, link-local, CGNAT and reserved addresses', async () => {
    for (const address of ['10.0.0.5', '127.0.0.1', '169.254.1.1', '100.64.0.9', '192.168.1.1', '172.16.0.1', '0.0.0.0', '240.0.0.1', '198.18.0.1']) {
      resolve4.mockResolvedValue([address]);
      await expect(makeService({ serverIp: '' }).check('exemplu.ro'), address).rejects.toMatchObject({ statusCode: 400, message: PRIVATE_ADDRESS_MESSAGE });
      await expect(makeService({ serverIp: '' }).apply('exemplu.ro'), address).rejects.toMatchObject({ statusCode: 400 });
    }
    resolve4.mockResolvedValue([SERVER_IP, '10.0.0.5']);
    await expect(makeService().check('exemplu.ro')).rejects.toMatchObject({ statusCode: 400 });
    expect(caddy.loads).toHaveLength(0);
  });

  it('refuses to continue when the current proxy config is not a JSON object', async () => {
    for (const body of ['<html>ok</html>', '[1]', '"text"', '42']) {
      caddy.configBody = body;
      await expect(makeService().apply('exemplu.ro'), body).rejects.toMatchObject({ statusCode: 502 });
    }
    expect(caddy.loads).toHaveLength(0);
    expect(await pending()).toBeUndefined();
    caddy.configBody = 'null';
    await expect(makeService().apply('exemplu.ro')).resolves.toMatchObject({ proxy: 'applied' });
  });

  it('waits against a real deadline and hands the remaining time to the probe', async () => {
    certificateReady.mockImplementation(async () => { clock.t += 40000; return false; }); // each probe is slow
    await expect(makeService().apply('exemplu.ro')).rejects.toMatchObject({ statusCode: 502 });
    expect(certificateReady).toHaveBeenCalledTimes(2); // probe to 40 s, sleep to 70 s, probe to 110 s: past the 90 s deadline
    const timeouts = certificateReady.mock.calls.map(call => call[1]);
    expect(timeouts.every(ms => ms >= 1 && ms <= 5000)).toBe(true);
  });

  it('PUT /settings refuses the internal restore key', () => {
    expect(() => validateSettingsUpdate({ proxy_restore_pending: '{}' })).toThrow('nu poate fi modificată');
  });

  describe('routes', () => {
    beforeEach(async () => {
      const app = express();
      app.use(express.json());
      app.use('/api/v1', requireSetupComplete(setup));
      app.use('/api/v1/setup', createSetupRouter(setup, undefined, makeService({ caddyAdminUrl: '' })));
      app.use(errorHandler);
      server = app.listen(0);
      await new Promise<void>(resolve => server.once('listening', resolve));
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const code = (await setup.issueCode())!;
      token = (await setup.claimAdmin({ code, email: 'boss@example.test', password: 'correct horse battery' })).accessToken;
    });
    const call = (path: string, body: unknown, auth: string | null = token) =>
      fetch(`${url}/api/v1/setup${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        body: JSON.stringify(body),
      });

    it('needs the administrator token', async () => {
      expect((await call('/domain/check', { domain: 'exemplu.ro' }, null)).status).toBe(401);
      expect((await call('/domain/apply', { domain: 'exemplu.ro' }, null)).status).toBe(401);
    });

    it('rejects arrays, objects and missing values before the service runs', async () => {
      for (const domain of [['exemplu.ro'], { a: 1 }, 5, undefined, '']) {
        expect((await call('/domain/check', { domain })).status, JSON.stringify(domain)).toBe(400);
      }
      expect(resolve4).not.toHaveBeenCalled();
    });

    it('checks and applies a domain', async () => {
      const checked = await (await call('/domain/check', { domain: 'exemplu.ro' })).json();
      expect(checked.data).toEqual({ resolves: [SERVER_IP], matchesServer: true });
      const applied = await (await call('/domain/apply', { domain: 'exemplu.ro' })).json();
      expect(applied.data).toEqual({ proxy: 'not_configured', certificate: false, url: 'https://exemplu.ro' });
    });

    it('answers 400 for an IP and 409 for a DNS mismatch', async () => {
      expect((await call('/domain/apply', { domain: '1.2.3.4' })).status).toBe(400);
      resolve4.mockResolvedValue(['8.8.4.4']);
      expect((await call('/domain/apply', { domain: 'exemplu.ro' })).status).toBe(409);
    });
  });
});
