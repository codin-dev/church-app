import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect: vi.fn(async () => ({ query: poolQuery, release: vi.fn() })) },
}));

import memberProfileRoutes from '../memberProfile.routes';
import { config } from '../../config/env';

const token = jwt.sign({ userId: 4, email: 'a@example.test', roles: [], permissions: [] }, config.jwt.secret);
const app = express();
app.use(express.json());
app.use('/profile', memberProfileRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;
beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => {
  poolQuery.mockReset();
  poolQuery.mockResolvedValue({ rows: [{ email: true, push: true, sms: true, promptAnswered: true, hasMember: true, hasPhone: true }] });
});

const put = (body: unknown, auth = true) => fetch(`${baseUrl}/profile/me/notifications`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

describe('PUT /profile/me/notifications', () => {
  it('saves the caller\'s own choices', async () => {
    const res = await put({ email: true, push: false, sms: true });
    expect(res.status).toBe(200);
    const update = poolQuery.mock.calls.find(([sql]) => String(sql).startsWith('UPDATE users'));
    expect(update![1]).toEqual([4, true, false, true]);
  });

  it('refuses a value that is not a boolean, or a missing one', async () => {
    expect((await put({ email: 'yes', push: true, sms: false })).status).toBe(400);
    expect((await put({ email: true, push: true })).status).toBe(400);
  });

  it('needs a login', async () => {
    expect((await put({ email: true, push: true, sms: true }, false)).status).toBe(401);
  });
});
