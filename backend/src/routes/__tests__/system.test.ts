import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({
  pool: { query: vi.fn(async () => ({ rows: [] })) },
}));

import systemRoutes from '../system.routes';
import healthRoutes from '../health.routes';
import { config } from '../../config/env';

const sign = (roles: string[]) => jwt.sign({ userId: 1, email: 'a@b.ro', roles, permissions: [] }, config.jwt.secret);

const app = express();
app.use('/', healthRoutes);
app.use('/api/v1/system', systemRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

beforeAll(async () => {
  process.env.APP_VERSION = '1.4.2';
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  delete process.env.APP_VERSION;
  await new Promise<void>(resolve => server.close(() => resolve()));
});

const get = (path: string, token?: string) =>
  fetch(`${baseUrl}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe('GET /api/v1/system/version', () => {
  it('is 401 without a token', async () => {
    expect((await get('/api/v1/system/version')).status).toBe(401);
  });

  it('is 403 for a non-admin', async () => {
    expect((await get('/api/v1/system/version', sign(['member']))).status).toBe(403);
  });

  it('returns the version for an admin', async () => {
    const res = await get('/api/v1/system/version', sign(['admin']));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { version: '1.4.2' } });
  });
});

describe('GET /health', () => {
  it('includes the version', async () => {
    const body = await (await get('/health')).json();
    expect(body.version).toBe('1.4.2');
  });
});
