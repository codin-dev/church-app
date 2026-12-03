import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({
  pool: { query: vi.fn(async () => ({ rows: [] })) },
}));
const feed = vi.hoisted(() => ({ versions: [] as string[], configured: false, readOk: true, reads: 0 }));
vi.mock('../../services/releaseNotice/UpdateFeedService', () => ({
  updateFeed: {
    releases: () => feed.versions.map((version) => ({ version, publishedAt: '2026-12-01', notes: '- a' })),
    configured: () => feed.configured,
    checkNow: async () => { feed.reads += 1; return feed.readOk; },
  },
}));
vi.mock('../../services/releaseNotice/bundledChangelog', () => ({
  bundledChangelog: () => [{ version: '1.4.2', notes: '- nou' }],
}));
const repo = vi.hoisted(() => ({
  lastUpgrade: vi.fn(async () => ({ from: null, rolledBack: false })),
  seen: vi.fn(async () => ({ updateAvailable: null, whatsNew: null })),
  markSeen: vi.fn(async () => {}),
}));
vi.mock('../../repositories/ReleaseNoticeRepository', () => ({
  ReleaseNoticeRepository: vi.fn(function () { return repo; }),
}));

import systemRoutes from '../system.routes';
import healthRoutes from '../health.routes';
import { config } from '../../config/env';

const sign = (roles: string[]) => jwt.sign({ userId: 1, email: 'a@b.ro', roles, permissions: [] }, config.jwt.secret);

const app = express();
app.use(express.json());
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

beforeEach(() => {
  feed.versions = [];
  repo.markSeen.mockClear();
});

const get = (path: string, token?: string) =>
  fetch(`${baseUrl}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const post = (path: string, body: unknown, token?: string) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

describe('GET /api/v1/system/version', () => {
  it('is 401 without a token', async () => {
    expect((await get('/api/v1/system/version')).status).toBe(401);
  });

  it('is 403 for a non-admin', async () => {
    expect((await get('/api/v1/system/version', sign(['member']))).status).toBe(403);
  });

  it('returns the version for a secretary', async () => {
    expect((await get('/api/v1/system/version', sign(['secretary']))).status).toBe(200);
  });

  it('returns the version for an admin', async () => {
    const res = await get('/api/v1/system/version', sign(['admin']));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { version: '1.4.2', latest: null } });
  });

  it('includes the newest published version when it is newer', async () => {
    feed.versions = ['1.5.0', '1.4.2'];
    const res = await get('/api/v1/system/version', sign(['admin']));
    expect((await res.json()).data).toEqual({ version: '1.4.2', latest: '1.5.0' });
  });
});

describe('GET /api/v1/system/release-notice', () => {
  const path = '/api/v1/system/release-notice';

  it('is 401 without a token', async () => {
    expect((await get(path)).status).toBe(401);
  });

  it('is 403 for a member', async () => {
    const res = await get(path, sign(['member']));
    expect(res.status).toBe(403);
    expect((await res.json()).message).toBe('Doar administratorii și secretarii au acces aici');
  });

  it.each([['secretary'], ['admin']])('returns the notice for %s', async (role) => {
    feed.versions = ['1.5.0'];
    const res = await get(path, sign([role]));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.current).toBe('1.4.2');
    expect(body.data.updateAvailable.latest).toBe('1.5.0');
    expect(body.data.whatsNew).toEqual({ from: null, versions: [{ version: '1.4.2', notes: '- nou' }] });
  });
});

describe('POST /api/v1/system/release-notice/seen', () => {
  const path = '/api/v1/system/release-notice/seen';

  it('is 401 without a token', async () => {
    expect((await post(path, { kind: 'whats_new', version: '1.4.2' })).status).toBe(401);
  });

  it('is 403 for a member', async () => {
    expect((await post(path, { kind: 'whats_new', version: '1.4.2' }, sign(['member']))).status).toBe(403);
  });

  it.each([
    [{ kind: 'other' }],
    [{ kind: 'other', version: '1.4.2' }],
    [{ kind: 'whats_new', version: '1.4' }],
    [{ kind: 'whats_new', version: 142 }],
  ])('is 400 for an invalid body %j', async (body) => {
    const res = await post(path, body, sign(['secretary']));
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Notificarea nu mai este actuală');
    expect(repo.markSeen).not.toHaveBeenCalled();
  });

  it('is 400 for a version that is not the one shown', async () => {
    const res = await post(path, { kind: 'whats_new', version: '1.4.1' }, sign(['secretary']));
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Notificarea nu mai este actuală');
  });

  it('is 204 and records the notice as seen', async () => {
    const res = await post(path, { kind: 'whats_new', version: '1.4.2' }, sign(['secretary']));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(repo.markSeen).toHaveBeenCalledWith(1, 'whats_new', '1.4.2');
  });
});

describe('POST /api/v1/system/update-check', () => {
  const post = (token?: string) => fetch(`${baseUrl}/api/v1/system/update-check`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  it('is 401 without a token', async () => {
    expect((await post()).status).toBe(401);
  });

  it('is 403 for a member', async () => {
    expect((await post(sign(['member']))).status).toBe(403);
  });

  beforeEach(() => { feed.versions = []; feed.configured = false; feed.readOk = true; feed.reads = 0; });

  it('answers a secretary, and says so when no feed is configured', async () => {
    const res = await post(sign(['secretary']));
    expect(feed.reads).toBe(0);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { configured: false, checked: false, notice: { current: '1.4.2', updateAvailable: null, whatsNew: null } },
    });
  });

  it('reads the feed now and lists the newer versions, even ones this person already closed', async () => {
    feed.configured = true;
    feed.versions = ['1.5.0', '1.4.2'];
    repo.seen.mockResolvedValueOnce({ updateAvailable: '1.5.0', whatsNew: null } as never);
    const res = await post(sign(['admin']));
    const { data } = await res.json();
    expect(feed.reads).toBe(1);
    expect(data.configured).toBe(true);
    expect(data.checked).toBe(true);
    expect(data.notice.updateAvailable.latest).toBe('1.5.0');
    expect(data.notice.whatsNew).toBeNull();
  });

  it('says when the feed could not be read', async () => {
    feed.configured = true;
    feed.readOk = false;
    const { data } = await (await post(sign(['admin']))).json();
    expect(data).toMatchObject({ configured: true, checked: false });
  });
});

describe('GET /health', () => {
  it('includes the version', async () => {
    const body = await (await get('/health')).json();
    expect(body.version).toBe('1.4.2');
  });
});
