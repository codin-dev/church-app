import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { userService, roleService } = vi.hoisted(() => ({
  userService: { list: vi.fn(), invite: vi.fn(), getDetail: vi.fn() },
  roleService: { update: vi.fn() },
}));

// authenticate reads live access from the database; tests take it from the signed token.
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/AccessUserService', () => ({ AccessUserService: class { constructor() { return userService; } } }));
vi.mock('../../services/AccessRoleService', () => ({ AccessRoleService: class { constructor() { return roleService; } } }));

import accessRoutes from '../access.routes';
import { config } from '../../config/env';

const ALL_PERMISSIONS = ['view_users', 'manage_users', 'manage_roles', 'view_members', 'manage_members'];
const sign = (roles: string[], permissions: string[]) =>
  jwt.sign({ userId: 1, email: 'a@b.ro', roles, permissions }, config.jwt.secret);

const app = express();
app.use(express.json());
app.use('/access', accessRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const call = async (method: string, path: string, token: string | null, body?: unknown) => {
  const response = await fetch(`${baseUrl}/access${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const ADMIN = () => sign(['admin'], []);

describe('access API', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  beforeEach(() => {
    vi.clearAllMocks();
    userService.list.mockResolvedValue([]);
    userService.invite.mockResolvedValue({ userId: 30 });
  });

  it('rejects a request without a token', async () => {
    expect((await call('GET', '/users', null)).status).toBe(401);
  });

  it('rejects a pastor even with every permission', async () => {
    expect((await call('GET', '/users', sign(['pastor'], ALL_PERMISSIONS))).status).toBe(403);
  });

  it('lets an admin list users', async () => {
    const res = await call('GET', '/users', ADMIN());
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('rejects an invite with an invalid email', async () => {
    const res = await call('POST', '/users/invite', ADMIN(), { email: 'nu-e-email', displayName: 'X', roleIds: [] });
    expect(res.status).toBe(400);
    expect(userService.invite).not.toHaveBeenCalled();
  });

  it('rejects a role update whose permissions are not an array', async () => {
    const res = await call('PUT', '/roles/5', ADMIN(), { permissions: 'manage_songs' });
    expect(res.status).toBe(400);
    expect(roleService.update).not.toHaveBeenCalled();
  });
});
