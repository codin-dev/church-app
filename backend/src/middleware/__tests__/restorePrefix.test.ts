import { AddressInfo } from 'net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { restorePrefix } from '../restorePrefix';

const app = express();
app.get('/health', (_req, res) => { res.json({ route: 'health' }); });
app.use(restorePrefix('/api/v1', { warn: vi.fn() }));
// Mounted after restorePrefix, as in index.ts
app.get(['/ready', '/live'], (req, res) => { res.json({ route: req.path }); });
app.get('/api/v1/auth/login', (req, res) => { res.json({ route: 'login', url: req.originalUrl, q: req.query.a }); });
// Mounted like oidc-provider: it derives its mount path from originalUrl minus the url it sees
app.use('/api/v1/mounted', (req, res) => { res.json({ url: req.url, originalUrl: req.originalUrl }); });
app.use((req, res) => { res.status(404).json({ route: 'none', url: req.url }); });

let server: ReturnType<typeof app.listen>;
let url: string;
beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

describe('restorePrefix', () => {
  it('routes a stripped path and keeps the query string', async () => {
    const body = await (await fetch(`${url}/auth/login?a=1`)).json();
    expect(body).toMatchObject({ route: 'login', q: '1' });
  });

  it('puts the prefix back in originalUrl too', async () => {
    const body = await (await fetch(`${url}/mounted/x?a=1`)).json();
    expect(body).toEqual({ url: '/x?a=1', originalUrl: '/api/v1/mounted/x?a=1' });
  });

  it('leaves a prefixed path alone', async () => {
    const body = await (await fetch(`${url}/api/v1/auth/login`)).json();
    expect(body).toMatchObject({ route: 'login', url: '/api/v1/auth/login' });
  });

  it('does not touch /health', async () => {
    expect(await (await fetch(`${url}/health`)).json()).toEqual({ route: 'health' });
  });

  it('does not touch /ready and /live when they come after it', async () => {
    expect(await (await fetch(`${url}/ready`)).json()).toEqual({ route: '/ready' });
    expect(await (await fetch(`${url}/live`)).json()).toEqual({ route: '/live' });
  });

  it('warns once per process, however many requests are stripped', async () => {
    const freshWarn = vi.fn();
    const fresh = express();
    fresh.use(restorePrefix('/api/v1', { warn: freshWarn }));
    fresh.use((_req, res) => { res.json({}); });
    const freshServer = fresh.listen(0);
    await new Promise<void>(resolve => freshServer.once('listening', resolve));
    const freshUrl = `http://127.0.0.1:${(freshServer.address() as AddressInfo).port}`;
    await fetch(`${freshUrl}/auth/login`);
    await fetch(`${freshUrl}/auth/login`);
    freshServer.close();
    expect(freshWarn).toHaveBeenCalledTimes(1);
    expect(freshWarn.mock.calls[0][0]).toContain('Path prefixes: Keep prefixes');
  });
});
