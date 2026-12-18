import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, state } = vi.hoisted(() => ({
  poolQuery: vi.fn(),
  state: { stageInProject: true, existing: null as Record<string, unknown> | null, memberExists: true, otherProject: false },
}));

// authenticate reads live access from the database; tests take it from the signed token.
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));

vi.mock('../../config/database', () => ({ pool: { query: poolQuery, connect: vi.fn() } }));

import projectRoutes from '../project.routes';
import { config } from '../../config/env';
import { todayInBucharest } from '../../utils/bucharestDate';

const now = new Date('2026-10-01T10:00:00Z');
const projectRow = {
  id: 1, title: 'T', slug: 'x', description: null, visibility: 'draft', status: 'active',
  contribution_info: null, created_by: 1, created_at: now, updated_at: now,
};
const stageRow = {
  id: 4, project_id: 1, position: 1, title: 'S', description: null, target_mode: 'open',
  target_amount: null, auto_thresholds: true, display_style: 'bar', brick_value: null,
  status: 'completed', is_public: true, completed_at: null, created_at: now, updated_at: now,
};
const dto = (over: Record<string, unknown> = {}) => ({
  id: 9, project_id: 1, stage_id: null, stage_title: null, kind: 'individual', amount: '100.00',
  contributed_on: '2026-09-01', member_id: 3, member_name: 'Ion', method: 'cash', description: null,
  envelope_count: null, internal_note: null, created_at: now, ...over,
});

const sqlHandler = async (sql: string) => {
  if (/FROM members WHERE id/.test(sql)) return { rows: state.memberExists ? [{ '?column?': 1 }] : [] };
  if (/FROM project_contributions c/.test(sql) && /c\.id = \$2/.test(sql) && state.otherProject) return { rows: [] };
  if (/FROM projects WHERE id/.test(sql)) return { rows: [projectRow] };
  if (/FROM project_stages WHERE project_id = \$1 AND id = \$2/.test(sql)) {
    return { rows: state.stageInProject ? [stageRow] : [] };
  }
  if (/FROM project_stage_thresholds/.test(sql)) return { rows: [] };
  if (/INSERT INTO project_contributions/.test(sql)) return { rows: [{ id: 9 }] };
  if (/FROM project_contributions c/.test(sql) && /c\.id = \$2/.test(sql)) {
    return { rows: state.existing ? [state.existing] : [dto()] };
  }
  if (/COUNT\(\*\) AS count/.test(sql)) return { rows: [{ count: '1' }] };
  if (/FROM project_contributions c/.test(sql)) return { rows: [dto()] };
  return { rows: [] };
};

const app = express();
app.use(express.json());
app.use('/projects', projectRoutes);
app.use((e: { statusCode?: number; message: string }, _r: Request, res: Response, _n: NextFunction) => {
  res.status(e.statusCode || 500).json({ success: false, message: e.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;
const token = (permissions: string[]) =>
  jwt.sign({ userId: 1, email: 'a@b.ro', roles: [], permissions }, config.jwt.secret);

const call = async (method: string, path: string, permissions: string[], body?: unknown) => {
  const response = await fetch(`${baseUrl}/projects${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(permissions)}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const MANAGE = ['manage_contributions'];
const valid = { kind: 'individual', amount: 100, contributedOn: '2026-09-01', method: 'cash', memberId: 3 };
const insertCall = () => poolQuery.mock.calls.find(c => /INSERT INTO project_contributions/.test(c[0]));
// Days from today in Bucharest, the calendar the validator uses (the machine's own time zone may be a day off around midnight)
const localDate = (offsetDays: number) => {
  const d = new Date(`${todayInBucharest()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

describe('project contributions admin API', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));
  beforeEach(() => {
    state.stageInProject = true;
    state.existing = null;
    state.memberExists = true;
    state.otherProject = false;
    poolQuery.mockReset();
    poolQuery.mockImplementation(sqlHandler);
  });

  it('forbids without manage_contributions', async () => {
    expect((await call('POST', '/1/contributions', ['manage_projects'], valid)).status).toBe(403);
    expect((await call('GET', '/1/contributions', ['view_projects'])).status).toBe(403);
  });

  it('rejects an individual contribution without method', async () => {
    const res = await call('POST', '/1/contributions', MANAGE, { ...valid, method: undefined });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Alege cum a fost dată contribuția.');
  });

  it('rejects a future date but accepts today', async () => {
    const future = await call('POST', '/1/contributions', MANAGE, { ...valid, contributedOn: localDate(1) });
    expect(future.status).toBe(400);
    expect(future.body.message).toBe('Data nu poate fi în viitor.');
    expect((await call('POST', '/1/contributions', MANAGE, { ...valid, contributedOn: localDate(0) })).status).toBe(201);
  });

  it('rejects amounts with more than two decimals', async () => {
    expect((await call('POST', '/1/contributions', MANAGE, { ...valid, amount: 10.555 })).status).toBe(400);
  });

  it('rejects a stage from another project', async () => {
    state.stageInProject = false;
    const res = await call('POST', '/1/contributions', MANAGE, { ...valid, stageId: 4 });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Etapa aleasă nu aparține acestui proiect.');
  });

  it('allows contributions on a completed stage', async () => {
    expect((await call('POST', '/1/contributions', MANAGE, { ...valid, stageId: 4 })).status).toBe(201);
  });

  it('stores an aggregate with member_id and method null and default description', async () => {
    const res = await call('POST', '/1/contributions', MANAGE,
      { kind: 'aggregate', amount: 500, contributedOn: '2026-09-01', memberId: 5, method: 'cash', envelopeCount: 12 });
    expect(res.status).toBe(201);
    // [projectId, stageId, kind, amount, date, memberId, method, description, envelopeCount, note, userId]
    expect(insertCall()![1]).toEqual([1, null, 'aggregate', 500, '2026-09-01', null, null, 'Colectă', 12, null, 1]);
  });

  it('forces envelope_count to null for individual contributions', async () => {
    await call('POST', '/1/contributions', MANAGE, { ...valid, envelopeCount: 4 });
    expect(insertCall()![1][8]).toBeNull();
  });

  it('PUT merges onto the existing row and re-applies kind rules', async () => {
    state.existing = dto({ kind: 'aggregate', member_id: null, method: null, description: 'Colectă', envelope_count: 10 });
    const res = await call('PUT', '/1/contributions/9', MANAGE, { memberId: 7, amount: 250 });
    expect(res.status).toBe(200);
    const update = poolQuery.mock.calls.find(c => /UPDATE project_contributions SET stage_id/.test(c[0]))!;
    expect(update[0]).toContain('updated_at = NOW()');
    // [stage, kind, amount, date, member, method, description, envelopes, note, userId, id]
    expect(update[1]).toEqual([null, 'aggregate', 250, '2026-09-01', null, null, 'Colectă', 10, null, 1, 9]);
  });

  it('only merges editable fields and preserves explicit nulls', async () => {
    state.existing = dto({ internal_note: 'previous' });
    const extra = JSON.parse('{"__proto__":{"method":"other"},"constructor":{},"id":80,"projectId":12}');
    const res = await call('PUT', '/1/contributions/9', MANAGE, { ...extra, internalNote: null, amount: 25 });
    expect(res.status).toBe(200);
    const update = poolQuery.mock.calls.find(c => /UPDATE project_contributions SET stage_id/.test(c[0]))!;
    expect(update[1]).toEqual([null, 'individual', 25, '2026-09-01', 3, 'cash', null, null, null, 1, 9]);
  });

  it('DELETE soft-deletes and returns 204', async () => {
    const res = await call('DELETE', '/1/contributions/9', MANAGE);
    expect(res.status).toBe(204);
    const del = poolQuery.mock.calls.find(c => /deleted_at = NOW\(\)/.test(c[0]))!;
    expect(del[0]).toContain('deleted_by = $1');
    expect(del[1]).toEqual([1, 9]);
  });

  it('lists with defaults and validates the limit', async () => {
    const res = await call('GET', '/1/contributions?stageId=none', MANAGE);
    expect(res.status).toBe(200);
    expect(res.body.data.items[0].amount).toBe(100);
    expect(res.body.data).toMatchObject({ page: 1, limit: 25, total: 1 });
    expect((await call('GET', '/1/contributions?limit=101', MANAGE)).status).toBe(400);
  });

  it('rejects an unknown member on POST and on PUT', async () => {
    state.memberExists = false;
    const post = await call('POST', '/1/contributions', MANAGE, valid);
    expect(post.status).toBe(400);
    expect(post.body.message).toBe('Membrul ales nu există.');
    const put = await call('PUT', '/1/contributions/9', MANAGE, { memberId: 99 });
    expect(put.status).toBe(400);
    expect(put.body.message).toBe('Membrul ales nu există.');
    expect(insertCall()).toBeUndefined();
  });

  it('returns 404 for PUT/DELETE on a contribution of another project', async () => {
    state.otherProject = true;
    expect((await call('PUT', '/1/contributions/9', MANAGE, { amount: 5 })).status).toBe(404);
    expect((await call('DELETE', '/1/contributions/9', MANAGE)).status).toBe(404);
    expect(poolQuery.mock.calls.some(c => /UPDATE project_contributions/.test(c[0]))).toBe(false);
    const get = await call('GET', '/1/contributions/9', MANAGE);
    expect(get.status).toBe(404);
    expect(get.body.message).toBe('Contribuția nu a fost găsită.');
  });

  it('GET /:cid returns the contribution DTO', async () => {
    const res = await call('GET', '/1/contributions/9', MANAGE);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 9, projectId: 1, amount: 100, memberName: 'Ion' });
    expect((await call('GET', '/1/contributions/9', ['view_projects'])).status).toBe(403);
  });
});
