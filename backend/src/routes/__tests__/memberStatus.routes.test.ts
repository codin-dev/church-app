import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  currentUser: { value: null as null | { id: number; email: string; roles: string[]; permissions: string[] } },
  update: vi.fn(),
}));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/MemberService', () => ({ MemberService: class {} }));
vi.mock('../../services/MemberStatusService', () => ({
  MemberStatusService: class {
    updateMemberStatus = mocks.update;
    getImpact = async () => ({ accounts: [], family: [] });
    getHistory = async () => [];
  },
}));
vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>('../../middleware/auth');
  return {
    ...actual,
    authenticate: (req: Request & { user?: unknown }, _res: Response, next: NextFunction) => {
      req.user = mocks.currentUser.value ?? undefined;
      next();
    },
  };
});

import memberRoutes from '../member.routes';

const app = express();
app.use(express.json());
app.use('/api/members', memberRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;
const asUser = (permissions: string[]) => {
  mocks.currentUser.value = { id: 7, email: 'staff@example.test', roles: ['member'], permissions };
};
const call = (method: string, path: string, body?: unknown) => fetch(`${baseUrl}/api/members${path}`, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
});

beforeAll(() => {
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));
beforeEach(() => { mocks.update.mockReset(); mocks.update.mockResolvedValue({ id: 5 }); });

describe('member status routes', () => {
  it('view_members reads the history but neither previews nor changes a status', async () => {
    asUser(['view_members']);
    expect((await call('GET', '/5/status-history')).status).toBe(200);
    expect((await call('GET', '/5/status-impact?status=transfer')).status).toBe(403);
    expect((await call('POST', '/5/status', { status: 'deceased' })).status).toBe(403);
  });

  it('without view_members the history is refused', async () => {
    asUser([]);
    expect((await call('GET', '/5/status-history')).status).toBe(403);
  });

  it('manage_members previews and changes a status', async () => {
    asUser(['manage_members']);
    expect((await call('GET', '/5/status-impact?status=transfer')).status).toBe(200);
    const res = await call('POST', '/5/status', {
      status: 'transfer', transferToChurch: 'Biserica Speranța', effectiveDate: '2026-11-20', familyMemberIds: [6, 7],
    });
    expect(res.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(5, expect.objectContaining({ effectiveDate: '2026-11-20', familyMemberIds: [6, 7] }), 7);
  });

  it('refuses a bad status, date or family list before reaching the service', async () => {
    asUser(['manage_members']);
    expect((await call('GET', '/5/status-impact?status=gone')).status).toBe(400);
    expect((await call('POST', '/5/status', { status: 'deceased', effectiveDate: '2026-02-30' })).status).toBe(400);
    expect((await call('POST', '/5/status', { status: 'transfer', familyMemberIds: ['x'] })).status).toBe(400);
    expect((await call('POST', '/5/status', { status: 'transfer', familyMemberIds: 'all' })).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
