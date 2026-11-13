import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { mergeMembers } = vi.hoisted(() => ({ mergeMembers: vi.fn().mockResolvedValue({ transferredRelationships: 0, transferredUser: false }) }));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/DiagnosticsService', () => ({
  DiagnosticsService: class {
    mergeMembers = mergeMembers;
  },
}));
// The signed-in user comes from a test header; authorize() stays the real one
vi.mock('../../middleware/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('../../middleware/auth')>()),
  authenticate: (req: Request, _res: Response, next: NextFunction) => {
    const roles = String(req.headers['x-test-roles'] ?? '').split(',').filter(Boolean);
    (req as Request & { user: unknown }).user = { id: 7, roles, permissions: ['manage_members', 'delete_members'] };
    next();
  },
}));

import diagnosticsRoutes from '../diagnostics.routes';
import { errorHandler } from '../../middleware/errorHandler';

const app = express();
app.use(express.json());
app.use('/api/v1/diagnostics', diagnosticsRoutes);
app.use(errorHandler);

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const merge = (roles: string) => fetch(`${baseUrl}/api/v1/diagnostics/members/merge`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-test-roles': roles },
  body: JSON.stringify({ keepMemberId: 1, removeMemberId: 2 }),
});

describe('member merge route', () => {
  beforeAll(() => {
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  // A merge deletes one member record and can move a sign-in account: only an administrator does it
  it('refuses a user who is not an administrator, even with the rights to manage and delete members', async () => {
    expect((await merge('secretary')).status).toBe(403);
    expect(mergeMembers).not.toHaveBeenCalled();
  });

  it('lets an administrator through', async () => {
    expect((await merge('admin')).status).toBe(200);
    expect(mergeMembers).toHaveBeenCalledWith(1, 2, 7);
  });
});
