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

import committeeRoutes from '../committee.routes';
import committeeRoleRoutes from '../committeeRole.routes';
import { config } from '../../config/env';

const sign = (permissions: string[]) => jwt.sign({ userId: 1, email: 'a@b.ro', roles: [], permissions }, config.jwt.secret);
const MANAGER = () => sign(['manage_committees']);

const app = express();
app.use(express.json());
app.use('/committees', committeeRoutes);
app.use('/committee-roles', committeeRoleRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;
const roles = new Set(['pastor', 'conducator', 'secretar', 'casier', 'cenzor', 'membru', 'trezorier']);

const call = async (method: string, path: string, token: string | null, body?: unknown) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

/** Answers by the SQL asked: a committee that exists, no members yet, roles from the set above */
beforeEach(() => {
  poolQuery.mockReset();
  poolQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (/FROM committee_roles r WHERE r\.key|FROM committee_roles WHERE key/.test(sql)) {
      return roles.has(String(params[0])) ? { rows: [{ key: params[0], label: String(params[0]) }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (/SELECT \* FROM committees WHERE id/.test(sql)) return { rows: [{ id: 5, name: 'C' }], rowCount: 1 };
    if (/FROM committee_members cm/.test(sql)) return { rows: [], rowCount: 0 };
    if (/INSERT INTO committee_members/.test(sql)) return { rows: [{ id: 9, committee_id: 5, member_id: 3, role: params[2] }], rowCount: 1 };
    if (/FROM members WHERE id/.test(sql)) return { rows: [{ first_name: 'A', last_name: 'B' }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
});

beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

describe('committee members and roles', () => {
  it('accepts a custom role when adding a member', async () => {
    const response = await call('POST', '/committees/5/members', MANAGER(), { member_id: 3, role: 'trezorier' });
    expect(response.status).toBe(201);
    expect(response.body.data.role).toBe('trezorier');
  });

  it('rejects an unknown role', async () => {
    const response = await call('POST', '/committees/5/members', MANAGER(), { member_id: 3, role: 'necunoscut' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Rolul nu există');
    expect(poolQuery.mock.calls.some(([sql]) => /INSERT INTO committee_members/.test(sql))).toBe(false);
  });

  it('rejects a blank role before touching the database', async () => {
    expect((await call('POST', '/committees/5/members', MANAGER(), { member_id: 3, role: '  ' })).status).toBe(400);
    expect((await call('PUT', '/committees/5/members/3', MANAGER(), { role: '' })).status).toBe(400);
    expect(poolQuery).not.toHaveBeenCalled();
  });

  it('lists the roles to any signed-in user, but only the settings permission changes them', async () => {
    expect((await call('GET', '/committee-roles', null)).status).toBe(401);
    expect((await call('GET', '/committee-roles', sign([]))).status).toBe(200);
    // Committee management is not enough: renaming a role belongs to the settings
    const writes: Array<[string, string, unknown?]> = [
      ['POST', '', { label: 'Nou' }], ['PUT', '/casier', { label: 'Nou' }], ['DELETE', '/casier'],
    ];
    for (const [method, path, body] of writes) {
      expect((await call(method, `/committee-roles${path}`, null, body)).status).toBe(401);
      expect((await call(method, `/committee-roles${path}`, MANAGER(), body)).status).toBe(403);
      expect((await call(method, `/committee-roles${path}`, sign(['view_settings']), body)).status).toBe(403);
    }
  });

  it('refuses a blank label with the settings permission', async () => {
    expect((await call('POST', '/committee-roles', sign(['manage_settings']), { label: '   ' })).status).toBe(400);
    expect((await call('PUT', '/committee-roles/casier', sign(['manage_settings']), {})).status).toBe(400);
  });
});
