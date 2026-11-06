import { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { loadLiveAccess } = vi.hoisted(() => ({ loadLiveAccess: vi.fn() }));
vi.mock('../../access/accessCache', () => ({ loadLiveAccess, invalidateAccess: vi.fn() }));

import { authenticate, authorize, requireAdmin } from '../auth';
import { config } from '../../config/env';
import { AuthenticatedRequest } from '../../types';

const sign = (claims: Record<string, unknown> = {}) =>
  jwt.sign({ userId: 7, email: 'a@b.ro', roles: [], permissions: [], ...claims }, config.jwt.secret);

const live = (over: Record<string, unknown> = {}) => ({
  roles: ['member'], permissions: [], isActive: true, sessionsRevokedAt: null, ...over,
});

/** Runs an express middleware and resolves with the error passed to next (or undefined). */
const run = (mw: (req: any, res: Response, next: NextFunction) => unknown, req: Partial<AuthenticatedRequest>) =>
  new Promise<unknown>(resolve => {
    mw(req, {} as Response, (err?: unknown) => resolve(err));
  });

const reqWith = (token: string) => ({ headers: { authorization: `Bearer ${token}` } }) as unknown as AuthenticatedRequest;

describe('authenticate', () => {
  beforeEach(() => loadLiveAccess.mockReset());

  it('rejects a deactivated account even with a valid token', async () => {
    loadLiveAccess.mockResolvedValue(live({ isActive: false }));
    const err = await run(authenticate, reqWith(sign())) as Error & { statusCode?: number };
    expect(err.statusCode).toBe(401);
    expect(err.message).toBe('Contul este dezactivat');
  });

  it('rejects a token issued before sessions were revoked', async () => {
    const iat = Math.floor(Date.now() / 1000) - 60;
    loadLiveAccess.mockResolvedValue(live({ sessionsRevokedAt: new Date() }));
    const err = await run(authenticate, reqWith(sign({ iat }))) as Error & { statusCode?: number };
    expect(err.statusCode).toBe(401);
    expect(err.message).toBe('Sesiunea a fost încheiată. Autentifică-te din nou.');
  });

  it('rejects a user that no longer exists', async () => {
    loadLiveAccess.mockResolvedValue(null);
    const err = await run(authenticate, reqWith(sign())) as Error & { statusCode?: number };
    expect(err.statusCode).toBe(401);
  });

  it('takes roles and permissions from live access, not from the token', async () => {
    loadLiveAccess.mockResolvedValue(live({ permissions: ['view_songs'] }));
    const req = reqWith(sign({ permissions: [] }));
    expect(await run(authenticate, req)).toBeUndefined();
    expect(req.user).toEqual({ id: 7, email: 'a@b.ro', roles: ['member'], permissions: ['view_songs'] });
    expect(await run(authorize('view_songs'), req)).toBeUndefined();
  });
});

describe('authorize', () => {
  it('lets the admin role through any permission, even one added later', async () => {
    const req = { user: { id: 1, email: 'a', roles: ['admin'], permissions: [] } } as unknown as AuthenticatedRequest;
    expect(await run(authorize('any_future_permission'), req)).toBeUndefined();
  });

  it('rejects a user without the permission', async () => {
    const req = { user: { id: 1, email: 'a', roles: ['pastor'], permissions: ['view_songs'] } } as unknown as AuthenticatedRequest;
    const err = await run(authorize('manage_songs'), req) as Error & { statusCode?: number };
    expect(err.statusCode).toBe(403);
  });
});

describe('requireAdmin', () => {
  it('rejects a pastor holding every permission', async () => {
    const req = { user: { id: 2, email: 'p', roles: ['pastor'], permissions: ['manage_roles', 'manage_users'] } } as unknown as AuthenticatedRequest;
    const err = await run(requireAdmin, req) as Error & { statusCode?: number };
    expect(err.statusCode).toBe(403);
  });

  it('lets an admin through', async () => {
    const req = { user: { id: 1, email: 'a', roles: ['admin'], permissions: [] } } as unknown as AuthenticatedRequest;
    expect(await run(requireAdmin, req)).toBeUndefined();
  });
});
