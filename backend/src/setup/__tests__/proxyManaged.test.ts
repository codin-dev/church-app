import type { AddressInfo } from 'net';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { requireSetupComplete } from '../../middleware/requireSetupComplete';
import { errorHandler } from '../../middleware/errorHandler';
import { invalidateAccess } from '../../access/accessCache';
import { createSetupRouter } from '../setup.routes';
import { SetupService } from '../SetupService';
import { DomainService } from '../DomainService';
import { publicUrlConfig } from '../../config/publicUrl';

const pg = new ThrowawayPostgres();
let server: ReturnType<typeof express.application.listen>;
let url: string;

const SERVER_IP = '8.8.4.4';
let token = '';

async function boot(proxyAdminUrl: string): Promise<SetupService> {
  invalidateAccess();
  holder.pool = (await pg.freshDb()).pool;
  const service = new SetupService(undefined, undefined, undefined, undefined, () => proxyAdminUrl);
  const app = express();
  app.use(express.json());
  app.use('/api/v1', requireSetupComplete(service));
  app.use('/api/v1/setup', createSetupRouter(service, undefined, new DomainService({
    caddyAdminUrl: proxyAdminUrl, serverIp: SERVER_IP, resolve4: async () => [SERVER_IP],
    certificateReady: async () => true, sleep: async () => undefined,
  })));
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const code = (await service.issueCode())!;
  token = (await service.claimAdmin({ code, email: 'boss@example.test', password: 'correct horse battery' })).accessToken;
  return service;
}
const status = async () => (await (await fetch(`${url}/api/v1/setup/status`)).json()).data;

describe.skipIf(!binDir)('a proxy managed elsewhere (Coolify)', () => {
  beforeAll(() => pg.start('084'), 120000);
  afterAll(() => pg.stop());
  afterEach(() => { server?.close(); });

  it('with no proxy admin the wizard skips the domain step and uses PUBLIC_URL', async () => {
    await boot('');
    expect(await status()).toMatchObject({ required: true, proxyManaged: true });
    // With no saved domain the address comes from PUBLIC_URL (a saved domain being ignored is proved in DomainService.test.ts)
    expect(publicUrlConfig({ PUBLIC_URL: 'https://church.exemplu.ro/' } as NodeJS.ProcessEnv, null).frontendUrl).toBe('https://church.exemplu.ro');
  });

  it('with a proxy admin the status says the app manages it', async () => {
    await boot('http://caddy-admin:2019');
    expect((await status()).proxyManaged).toBe(false);
  });

  it('a complete install no longer says anything about the proxy', async () => {
    const service = await boot('');
    await holder.pool!.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('church_name', 'Biserica Exemplu'), ('public_domain', 'vechi.exemplu.ro')
      ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`);
    await service.applyTemplate('pentecostal');
    await service.acknowledgeLegal();
    // The domain step was never done, and a stale domain sits in the settings: finishing still works
    expect((await service.status()).steps.domain).toBeUndefined();
    await service.finish();
    expect(await status()).toEqual({ required: false, adminExists: true, steps: {} });
  });

  it('domain routes answer not_configured when the proxy is managed elsewhere', async () => {
    await boot('');
    const res = await fetch(`${url}/api/v1/setup/domain/apply`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ domain: 'church.exemplu.ro' }),
    });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    expect((await res.json()).data).toEqual({ proxy: 'not_configured', certificate: false, url: 'https://church.exemplu.ro' });
  });
});
