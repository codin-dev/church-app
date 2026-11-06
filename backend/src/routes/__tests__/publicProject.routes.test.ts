import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, state } = vi.hoisted(() => ({
  poolQuery: vi.fn(),
  state: { visibility: 'public', rateLimitHits: 1 },
}));

vi.mock('../../config/database', () => ({ pool: { query: poolQuery, connect: vi.fn() } }));

import publicProjectRoutes from '../publicProject.routes';
import { clearPublicProjectCache } from '../../services/publicProjectCache';

const now = new Date('2026-10-01T10:00:00Z');
const app = express();
app.use('/public/projects', publicProjectRoutes);
app.use((e: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(e.statusCode || 500).json({ success: false, message: e.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(e => (e ? reject(e) : resolve())));
});

beforeEach(() => {
  vi.clearAllMocks();
  clearPublicProjectCache();
  state.visibility = 'public';
  state.rateLimitHits = 1;
  poolQuery.mockImplementation(async (sql: string) => {
    if (sql.includes('INSERT INTO public_api_rate_limits')) {
      return { rows: [{ request_count: state.rateLimitHits, window_started_at: new Date() }] };
    }
    if (/FROM projects\b.*WHERE slug/s.test(sql)) {
      return { rows: [{
        id: 1, title: 'T', slug: 'cladirea', description: null, visibility: state.visibility, status: 'active',
        contribution_info: null, created_by: 1, created_at: now, updated_at: now,
      }] };
    }
    return { rows: [] };
  });
});

const get = (slug = 'cladirea') => fetch(`${baseUrl}/public/projects/${slug}`);

describe('GET /public/projects/:slug', () => {
  it('returns 200 with a short public cache header', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=30');
    const body = await res.json();
    expect(body.data).toMatchObject({ slug: 'cladirea', visibility: 'public', stages: [], currentStageId: null });
  });

  it.each(['members', 'draft'])('returns 404 for a %s project', async (visibility) => {
    state.visibility = visibility;
    expect((await get()).status).toBe(404);
  });

  it('allows 1000 requests per IP in the window', async () => {
    state.rateLimitHits = 1000;
    expect((await get()).status).toBe(200);
  });

  it('returns 429 after 1000 requests in the window', async () => {
    state.rateLimitHits = 1001;
    const res = await get();
    expect(res.status).toBe(429);
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT (route_key, ip_hash)'),
      ['public-project', expect.any(String), 15 * 60 * 1000, 1001]
    );
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringMatching(/FROM projects/), expect.anything());
  });

  const projectReads = () => poolQuery.mock.calls.filter(([sql]) => !/public_api_rate_limits/.test(sql)).length;

  it('serves a second call within 30 s from the cache without touching the repositories', async () => {
    expect((await get()).status).toBe(200);
    const afterFirst = projectReads();
    expect(afterFirst).toBeGreaterThan(0);
    const second = await get();
    expect(second.status).toBe(200);
    expect(second.headers.get('cache-control')).toBe('public, max-age=30');
    expect((await second.json()).data).toMatchObject({ slug: 'cladirea' });
    expect(projectReads()).toBe(afterFirst);
  });

  it('caches a not-found answer for the same 30 s', async () => {
    state.visibility = 'draft';
    expect((await get()).status).toBe(404);
    const afterFirst = projectReads();
    expect((await get()).status).toBe(404);
    expect(projectReads()).toBe(afterFirst);
  });

  it('reloads after the 30 s have passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      expect((await get()).status).toBe(200);
      const afterFirst = projectReads();
      vi.setSystemTime(Date.now() + 31 * 1000);
      expect((await get()).status).toBe(200);
      expect(projectReads()).toBeGreaterThan(afterFirst);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('GET /public/projects/:slug/contributions', () => {
  const list = (qs = '') => fetch(`${baseUrl}/public/projects/cladirea/contributions${qs}`);

  beforeEach(() => {
    const base = poolQuery.getMockImplementation()!;
    poolQuery.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (/COUNT\(\*\) AS count FROM project_contributions/.test(sql)) return { rows: [{ count: '1' }] };
      if (sql.includes('FROM project_contributions')) {
        // Extra columns a careless query might return must still never reach the response.
        return { rows: [{
          contributed_on: '2026-09-28', kind: 'individual', envelope_count: null, amount: '150.00', stage_id: null,
          member_id: 3, member_name: 'Popescu Ion', method: 'cash', internal_note: 'secret',
        }] };
      }
      return base(sql, params);
    });
  });

  it('returns only date, kind, method, envelopes, amount and stage', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toEqual({
      total: 1,
      items: [{ contributedOn: '2026-09-28', kind: 'individual', method: 'cash', envelopeCount: null, amount: 150, stageId: null }],
    });
    expect(JSON.stringify(body)).not.toMatch(/Popescu|secret|member/);
  });

  it.each(['members', 'draft'])('returns 404 for a %s project', async (visibility) => {
    state.visibility = visibility;
    expect((await list()).status).toBe(404);
  });

  it.each(['?limit=500', '?page=0', '?stageId=abc'])('rejects an invalid query %s', async (qs) => {
    expect((await list(qs)).status).toBe(400);
  });
});
