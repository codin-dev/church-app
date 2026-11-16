import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { review } = vi.hoisted(() => ({
  review: { listPending: vi.fn(), approve: vi.fn(), reject: vi.fn() },
}));

// authenticate reads live access from the database; tests take it from the signed token.
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/AccountClaimReviewService', () => ({
  AccountClaimReviewService: class { constructor() { return review; } },
}));

import accountClaimReviewRoutes from '../accountClaimReview.routes';
import { config } from '../../config/env';

const sign = (permissions: string[], userId = 5) =>
  jwt.sign({ userId, email: 's@example.ro', roles: ['secretary'], permissions }, config.jwt.secret);
const APPROVER = () => sign(['approve_account_claims']);

const app = express();
app.use(express.json());
app.use('/account-claims', accountClaimReviewRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const call = async (method: string, path: string, token: string | null) => {
  const response = await fetch(`${baseUrl}/account-claims${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status, body: await response.json() };
};

describe('account claim review routes', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())));
  beforeEach(() => {
    vi.clearAllMocks();
    review.listPending.mockResolvedValue([{ userId: 9 }]);
  });

  it('refuses without a login', async () => {
    expect((await call('GET', '/', null)).status).toBe(401);
  });

  it('refuses every route without approve_account_claims', async () => {
    const token = sign(['view_registrations', 'approve_registrations']);
    expect((await call('GET', '/', token)).status).toBe(403);
    expect((await call('POST', '/9/approve', token)).status).toBe(403);
    expect((await call('POST', '/9/reject', token)).status).toBe(403);
    expect(review.approve).not.toHaveBeenCalled();
    expect(review.reject).not.toHaveBeenCalled();
  });

  it('lists pending claims', async () => {
    const result = await call('GET', '/', APPROVER());
    expect(result).toEqual({ status: 200, body: { success: true, data: [{ userId: 9 }] } });
  });

  it('approves and rejects as the logged-in approver', async () => {
    expect((await call('POST', '/9/approve', APPROVER())).status).toBe(200);
    expect(review.approve).toHaveBeenCalledWith(5, 9);
    expect((await call('POST', '/9/reject', APPROVER())).status).toBe(200);
    expect(review.reject).toHaveBeenCalledWith(5, 9);
  });

  it('refuses an id that is not a positive number', async () => {
    expect((await call('POST', '/abc/approve', APPROVER())).status).toBe(400);
    expect((await call('POST', '/0/reject', APPROVER())).status).toBe(400);
    expect(review.approve).not.toHaveBeenCalled();
  });
});
