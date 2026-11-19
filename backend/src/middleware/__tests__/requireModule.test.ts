import { readFileSync } from 'fs';
import { join } from 'path';
import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));
vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect: vi.fn(async () => ({ query: poolQuery, release: vi.fn() })) },
}));

import { MODULE_KEYS, MODULE_ROUTE_PREFIXES, ModuleKey } from '../../modules/modules';
import { CacheProviderFactory } from '../../services/cache';
import { SettingsService } from '../../services/SettingsService';
import { isModuleOn } from '../../modules/moduleState';
import { mountModuleGates, requireModule } from '../requireModule';

let store: Record<string, string>;

const app = express();
app.get('/songs-only', requireModule('songs'), (_req, res) => { res.json({ ok: true }); });
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

const gated = express();
mountModuleGates(gated, '/api/v1');
gated.use((_req, res) => { res.json({ ok: true }); });
gated.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let servers: ReturnType<typeof app.listen>[] = [];
let baseUrl: string;
let gatedUrl: string;

const listen = async (target: express.Express) => {
  const server = target.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

beforeAll(async () => {
  baseUrl = await listen(app);
  gatedUrl = await listen(gated);
});
afterAll(async () => {
  await Promise.all(servers.map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

beforeEach(async () => {
  store = {};
  await CacheProviderFactory.getProvider().deletePattern('church_settings:*');
  poolQuery.mockReset();
  poolQuery.mockImplementation(async (sql: string, params?: string[]) => {
    if (String(sql).includes('INSERT INTO church_settings')) {
      store[params![0]] = params![1];
      return { rows: [] };
    }
    return { rows: Object.entries(store).map(([setting_key, setting_value]) => ({ setting_key, setting_value })) };
  });
});

describe('requireModule', () => {
  it('blocks a disabled module', async () => {
    store.disabled_modules = '["songs"]';
    const res = await fetch(`${baseUrl}/songs-only`);
    expect(res.status).toBe(403);
    expect((await res.json()).message).toBe('Acest modul nu este activ.');
  });

  it('allows an enabled module', async () => {
    store.disabled_modules = '["inventory"]';
    expect((await fetch(`${baseUrl}/songs-only`)).status).toBe(200);
  });

  it('keeps every module on when nothing was ever saved', async () => {
    expect((await fetch(`${baseUrl}/songs-only`)).status).toBe(200);
  });

  it('treats invalid stored JSON as nothing disabled', async () => {
    for (const bad of ['{broken', '"songs"', '{"songs":true}', '', '[1,null]', '["unknown_module"]']) {
      store.disabled_modules = bad;
      await CacheProviderFactory.getProvider().deletePattern('church_settings:*');
      expect((await fetch(`${baseUrl}/songs-only`)).status).toBe(200);
    }
  });

  it('ignores unknown keys next to a valid one', async () => {
    store.disabled_modules = '["unknown_module","songs"]';
    expect((await fetch(`${baseUrl}/songs-only`)).status).toBe(403);
  });

  it('re-enabling restores access without restart', async () => {
    const settings = new SettingsService();
    await settings.updateSettings({ disabled_modules: '["songs"]' }, 1);
    expect((await fetch(`${baseUrl}/songs-only`)).status).toBe(403);
    await settings.updateSettings({ disabled_modules: '[]' }, 1);
    expect((await fetch(`${baseUrl}/songs-only`)).status).toBe(200);
  });

  it('does not touch the stored data of a module', async () => {
    await new SettingsService().updateSettings({ disabled_modules: '["songs"]' }, 1);
    const sql = poolQuery.mock.calls.map(([text]) => String(text));
    expect(sql.some(text => /DELETE|DROP|TRUNCATE/i.test(text))).toBe(false);
  });
});

describe('isModuleOn', () => {
  it('follows the stored list', async () => {
    store.disabled_modules = '["agenda"]';
    expect(await isModuleOn('agenda')).toBe(false);
    expect(await isModuleOn('songs')).toBe(true);
  });
});

describe('settings validation of modules', () => {
  it('rejects an unknown module key', async () => {
    await expect(new SettingsService().updateSettings({ disabled_modules: '["nope"]' }, 1))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(new SettingsService().updateSettings({ disabled_modules: '["songs","nope"]' }, 1))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(store.disabled_modules).toBeUndefined();
  });

  it('accepts every known key and an empty list', async () => {
    await new SettingsService().updateSettings({ disabled_modules: JSON.stringify(MODULE_KEYS) }, 1);
    await new SettingsService().updateSettings({ disabled_modules: '' }, 1);
  });
});

describe('mountModuleGates', () => {
  const entries = (Object.entries(MODULE_ROUTE_PREFIXES) as [ModuleKey, readonly string[]][])
    .flatMap(([key, prefixes]) => prefixes.map(prefix => [key, prefix] as const));

  it('covers every module key', () => {
    expect(Object.keys(MODULE_ROUTE_PREFIXES).sort()).toEqual([...MODULE_KEYS].sort());
  });

  it.each(entries)('%s: %s and its sub paths answer 403 when off, 200 when on', async (key, prefix) => {
    store.disabled_modules = JSON.stringify([key]);
    for (const path of [prefix, `${prefix}/anything/nested`]) {
      const res = await fetch(`${gatedUrl}/api/v1${path}`);
      expect(res.status).toBe(403);
    }
    store.disabled_modules = '[]';
    await CacheProviderFactory.getProvider().deletePattern('church_settings:*');
    expect((await fetch(`${gatedUrl}/api/v1${prefix}`)).status).toBe(200);
  });

  it('gates the agenda routes, the phone feed included', async () => {
    store.disabled_modules = '["agenda"]';
    expect((await fetch(`${gatedUrl}/api/v1/agenda`)).status).toBe(403);
    expect((await fetch(`${gatedUrl}/api/v1/agenda/feed/${'a'.repeat(48)}.ics`)).status).toBe(403);
  });

  it('leaves exactly the unavailability routes open when schedules is off', async () => {
    store.disabled_modules = '["schedules"]';
    const call = (method: string, path: string) => fetch(`${gatedUrl}/api/v1${path}`, { method }).then(r => r.status);
    expect(await call('GET', '/schedules/unavailabilities')).toBe(200);
    expect(await call('POST', '/schedules/unavailabilities')).toBe(200);
    expect(await call('DELETE', '/schedules/unavailabilities/5/2026-01-01')).toBe(200);
  });

  it('keeps every other schedule route gated, look-alikes included', async () => {
    store.disabled_modules = '["schedules"]';
    const call = (method: string, path: string) => fetch(`${gatedUrl}/api/v1${path}`, { method }).then(r => r.status);
    for (const [method, path] of [
      ['GET', '/schedules'], ['GET', '/schedules/12'], ['GET', '/schedules/role-types'],
      ['POST', '/schedules/unavailabilities/generate'],
      ['GET', '/schedules/unavailabilities/chat/history'],
      ['POST', '/schedules/unavailabilities/chat'],
      ['POST', '/schedules/unavailabilities/chat/save'],
      ['PUT', '/schedules/unavailabilities/status'],
      ['GET', '/schedules/unavailabilities/export/pdf'],
      ['GET', '/schedules/unavailabilities/export/image'],
      ['GET', '/schedules/unavailabilities/5/2026-01-01'],
      ['PUT', '/schedules/unavailabilities'],
      ['DELETE', '/schedules/unavailabilities'],
      ['GET', '/schedules/unavailabilitiesX'],
    ]) {
      expect(await call(method, path), `${method} ${path}`).toBe(403);
    }
  });

  it('never gates settings, authentication or shared routes', async () => {
    store.disabled_modules = JSON.stringify(MODULE_KEYS);
    for (const path of ['/settings', '/auth/login', '/members', '/public/church', '/events', '/church-servants']) {
      expect((await fetch(`${gatedUrl}/api/v1${path}`)).status).toBe(200);
    }
  });
});

describe('index.ts wiring', () => {
  const source = readFileSync(join(__dirname, '../../index.ts'), 'utf8');
  const mounts = [...source.matchAll(/app\.use\(`\$\{config\.server\.apiPrefix\}([^`]*)`/g)].map(m => ({ path: m[1], at: m.index! }));
  const gateAt = source.indexOf('mountModuleGates(app)');

  it('mounts the gates before any module router', () => {
    expect(gateAt).toBeGreaterThan(-1);
    const prefixes = Object.values(MODULE_ROUTE_PREFIXES).flat();
    const moduleMounts = mounts.filter(mount => prefixes.includes(mount.path));
    expect(moduleMounts.length).toBe(prefixes.length);
    for (const mount of moduleMounts) expect(mount.at).toBeGreaterThan(gateAt);
  });

  it('mounts nothing for the old songs and playlists routes, so they answer 404', () => {
    const paths = mounts.map(mount => mount.path);
    for (const gone of ['/songs', '/service-playlists']) {
      expect(paths.some(path => path === gone || path.startsWith(`${gone}/`)), gone).toBe(false);
    }
    expect(MODULE_ROUTE_PREFIXES.songs).toEqual(['/singing-groups']);
  });

  it('gates only prefixes that really are mounted', () => {
    const mounted = new Set(mounts.map(mount => mount.path));
    for (const prefix of Object.values(MODULE_ROUTE_PREFIXES).flat()) expect(mounted.has(prefix)).toBe(true);
  });
});
