import { readFileSync } from 'fs';
import { join } from 'path';
import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { requireSetupComplete, SETUP_REQUIRED_MESSAGE } from '../requireSetupComplete';

type Answer = () => Promise<boolean>;
let answer: Answer = async () => false;

const app = express();
app.get('/health', (_req, res) => { res.json({ ok: true }); });
app.use('/api/v1', requireSetupComplete({ isComplete: () => answer() }));
app.use('/api/v1/auth', (_req, res) => { res.json({ ok: true }); });
app.use('/api/v1/members', (_req, res) => { res.json({ ok: true }); });
app.use((_req, res) => { res.json({ ok: true }); });
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let url: string;
beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const call = (path: string, method = 'GET') => fetch(`${url}${path}`, { method });

describe('requireSetupComplete', () => {
  it('refuses registrations, /auth/register and /account-claim with 503 while incomplete', async () => {
    answer = async () => false;
    for (const [path, method] of [['/api/v1/registrations', 'POST'], ['/api/v1/auth/register', 'POST'], ['/api/v1/account-claim/start', 'POST'], ['/api/v1/members', 'GET'], ['/api/v1/legal/privacy-policy/versions', 'GET'], ['/api/v1/legal', 'POST'], ['/api/v1/auth/forgot-password', 'POST'], ['/api/v1/Auth/Register/', 'POST'], ['/API/V1/auth/register', 'POST'], ['/API/v1/members', 'GET'], ['/API/V1/account-claim/start', 'POST'], ['/API/V1/documents', 'GET']]) {
      const res = await call(path, method);
      expect(res.status, path).toBe(503);
      expect((await res.json()).message).toBe(SETUP_REQUIRED_MESSAGE);
    }
  });

  it('allows /setup, /auth/login, /auth/refresh, /settings, /public/church, /servant-types and the health routes', async () => {
    answer = async () => false;
    for (const path of ['/health', '/API/V1/auth/login', '/api/v1/setup/status', '/api/v1/auth/login', '/api/v1/auth/refresh', '/api/v1/auth/me', '/api/v1/legal/privacy-policy', '/api/v1/legal/terms-of-service/', '/api/v1/settings/church-identity', '/api/v1/public/church', '/api/v1/servant-types']) {
      expect((await call(path)).status, path).toBe(200);
    }
  });

  it('passes everything once complete', async () => {
    answer = async () => true;
    for (const path of ['/api/v1/registrations', '/api/v1/auth/register', '/api/v1/account-claim/start', '/api/v1/members']) {
      expect((await call(path)).status, path).toBe(200);
    }
  });

  it('answers 500, not open, when the state cannot be read', async () => {
    answer = async () => { throw new Error('connection refused'); };
    expect((await call('/api/v1/members')).status).toBe(500);
    expect((await call('/api/v1/setup/status')).status).toBe(500);
  });

  it('index.ts mounts the gate before /auth', () => {
    const source = readFileSync(join(__dirname, '../../index.ts'), 'utf8');
    const gateAt = source.indexOf('app.use(config.server.apiPrefix, requireSetupComplete(setupService))');
    const authAt = source.indexOf('app.use(`${config.server.apiPrefix}/auth`');
    const claimAt = source.indexOf('app.use(`${config.server.apiPrefix}/account-claim`');
    expect(gateAt).toBeGreaterThan(-1);
    expect(gateAt).toBeLessThan(authAt);
    expect(gateAt).toBeLessThan(claimAt);
    expect(gateAt).toBeGreaterThan(source.indexOf("app.use('/', healthRoutes)"));
  });
});
