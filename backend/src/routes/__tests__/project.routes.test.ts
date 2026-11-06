import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, clientQuery, connect, state } = vi.hoisted(() => ({
  poolQuery: vi.fn(),
  clientQuery: vi.fn(),
  connect: vi.fn(),
  state: {
    takenSlugs: [] as string[],
    contributionCount: 0,
    softDeletedCount: 0,
    stageIds: [4, 5],
    stageOverrides: {} as Record<string, unknown>,
  },
}));

// authenticate reads live access from the database; tests take it from the signed token.
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));

vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect },
}));

import projectRoutes from '../project.routes';
import { config } from '../../config/env';

const now = new Date('2026-10-01T10:00:00Z');
const projectRow = (slug = 'x') => ({
  id: 1, title: 'T', slug, description: null, visibility: 'draft', status: 'active',
  contribution_info: null, created_by: 1, created_at: now, updated_at: now,
});
const stageRow = (id: number) => ({
  id, project_id: 1, position: id, title: 'S', description: null, target_mode: 'open',
  target_amount: null, auto_thresholds: true, display_style: 'bar', brick_value: null,
  status: 'planned', is_public: true, completed_at: null, created_at: now, updated_at: now,
});

const sqlHandler = async (sql: string, params: unknown[] = []) => {
  if (/SELECT 1 FROM projects WHERE slug/.test(sql)) {
    return { rows: state.takenSlugs.includes(params[0] as string) ? [{ '?column?': 1 }] : [] };
  }
  if (/UPDATE projects/.test(sql)) return { rows: [projectRow()] };
  if (/INSERT INTO projects/.test(sql)) return { rows: [projectRow(params[1] as string)] };
  if (/FROM projects WHERE id/.test(sql)) return { rows: [projectRow()] };
  if (/COUNT\(\*\).*project_contributions/s.test(sql)) {
    // A query that skips soft-deleted rows only sees the live ones.
    const live = /deleted_at IS NULL/.test(sql);
    return { rows: [{ count: String(state.contributionCount + (live ? 0 : state.softDeletedCount)) }] };
  }
  if (/FROM project_stages WHERE project_id = \$1 AND id = \$2/.test(sql)) return { rows: [{ ...stageRow(4), ...state.stageOverrides }] };
  if (/FROM project_stage_thresholds WHERE stage_id = \$1/.test(sql)) {
    return { rows: [{ id: 1, stage_id: 4, amount: '1000.00', label: 'Prag' }] };
  }
  if (/FROM project_stages WHERE project_id = \$1/.test(sql)) {
    return { rows: state.stageIds.map(stageRow) };
  }
  return { rows: [] };
};

const signToken = (permissions: string[]) =>
  jwt.sign({ userId: 1, email: 'a@b.ro', roles: [], permissions }, config.jwt.secret);

const app = express();
app.use(express.json());
app.use('/projects', projectRoutes);
app.use((
  error: { statusCode?: number; message: string },
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const call = async (method: string, path: string, permissions: string[] | null, body?: unknown) => {
  const response = await fetch(`${baseUrl}/projects${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(permissions ? { Authorization: `Bearer ${signToken(permissions)}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const MANAGE = ['manage_projects'];

describe('projects admin API', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  beforeEach(() => {
    state.takenSlugs = [];
    state.contributionCount = 0;
    state.softDeletedCount = 0;
    state.stageIds = [4, 5];
    state.stageOverrides = {};
    poolQuery.mockReset();
    clientQuery.mockReset();
    connect.mockReset();
    poolQuery.mockImplementation(sqlHandler);
    clientQuery.mockImplementation(sqlHandler);
    connect.mockResolvedValue({ query: clientQuery, release: vi.fn() });
  });

  it('rejects requests without a token', async () => {
    expect((await call('GET', '/', null)).status).toBe(401);
  });

  it('forbids creating with only view_projects', async () => {
    const res = await call('POST', '/', ['view_projects'], { title: 'Clădirea nouă', visibility: 'draft', status: 'active' });
    expect(res.status).toBe(403);
  });

  it('creates a project with a generated slug, then suffixes -2 when taken', async () => {
    const payload = { title: 'Clădirea nouă', visibility: 'draft', status: 'active' };
    const first = await call('POST', '/', MANAGE, payload);
    expect(first.status).toBe(201);
    expect(first.body.data.slug).toBe('cladirea-noua');

    state.takenSlugs = ['cladirea-noua'];
    const second = await call('POST', '/', MANAGE, payload);
    expect(second.status).toBe(201);
    expect(second.body.data.slug).toBe('cladirea-noua-2');
  });

  it('rejects an explicit slug that is already taken', async () => {
    state.takenSlugs = ['biserica'];
    const res = await call('POST', '/', MANAGE, { title: 'Biserica', slug: 'biserica', visibility: 'draft', status: 'active' });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Adresa „biserica” este deja folosită de alt proiect.');
  });

  it('requires targetAmount for fixed stages', async () => {
    const res = await call('POST', '/1/stages', MANAGE, { title: 'Fundația', targetMode: 'fixed' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Introdu suma necesară.');
  });

  it('rejects non-increasing thresholds', async () => {
    const res = await call('POST', '/1/stages', MANAGE, {
      title: 'Fundația', targetMode: 'open',
      thresholds: [{ amount: 25000, label: 'A' }, { amount: 10000, label: 'B' }],
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Pragurile trebuie să aibă sume diferite, de la mic la mare.');
  });

  it('refuses to delete a stage with contributions', async () => {
    state.contributionCount = 3;
    const res = await call('DELETE', '/1/stages/4', MANAGE);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Etapa are contribuții. Mută-le sau arhivează proiectul.');
  });

  it('refuses to delete a project whose only contributions are soft-deleted', async () => {
    state.softDeletedCount = 2;
    const res = await call('DELETE', '/1', MANAGE);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Proiectul are contribuții. Arhivează-l în loc să-l ștergi.');
  });

  it('refuses to delete a stage whose only contributions are soft-deleted', async () => {
    state.softDeletedCount = 1;
    const res = await call('DELETE', '/1/stages/4', MANAGE);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Etapa are contribuții. Mută-le sau arhivează proiectul.');
  });

  it('deletes a stage without contributions', async () => {
    const res = await call('DELETE', '/1/stages/4', MANAGE);
    expect(res.status).toBe(204);
  });

  it('rejects a stage order that does not match the project', async () => {
    const res = await call('PUT', '/1/stage-order', MANAGE, { stageIds: [4, 99] });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Lista etapelor nu corespunde proiectului.');
  });

  describe('partial updates and input validation', () => {
    it('PUT stage with only isPublic keeps other fields and thresholds', async () => {
      state.stageOverrides = { status: 'active', completed_at: null };
      const res = await call('PUT', '/1/stages/4', MANAGE, { isPublic: false });
      expect(res.status).toBe(200);
      const update = clientQuery.mock.calls.find(([sql]) => /UPDATE project_stages/.test(sql))!;
      // [title, description, targetMode, targetAmount, autoThresholds, displayStyle, brickValue, status, isPublic, completedAt, id]
      expect(update[1]).toEqual(['S', null, 'open', null, true, 'bar', null, 'active', false, null, 4]);
      expect(clientQuery.mock.calls.some(([sql]) => /project_stage_thresholds/.test(sql))).toBe(false);
    });

    it('PUT stage replaces thresholds only when sent', async () => {
      const res = await call('PUT', '/1/stages/4', MANAGE, { thresholds: [{ amount: 500, label: 'A' }] });
      expect(res.status).toBe(200);
      expect(clientQuery.mock.calls.some(([sql]) => /DELETE FROM project_stage_thresholds/.test(sql))).toBe(true);
    });

    it('PUT project with only visibility updates just that column', async () => {
      const res = await call('PUT', '/1', MANAGE, { visibility: 'members' });
      expect(res.status).toBe(200);
      const update = poolQuery.mock.calls.find(([sql]) => /UPDATE projects/.test(sql))!;
      expect(update[0]).toMatch(/SET visibility = \$1, updated_at = NOW\(\)/);
      expect(update[1]).toEqual(['members', 1]);
    });

    it('rejects switching to fixed without any target amount', async () => {
      const res = await call('PUT', '/1/stages/4', MANAGE, { targetMode: 'fixed' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Introdu suma necesară.');
    });

    it('rejects an empty slug on PUT', async () => {
      const res = await call('PUT', '/1', MANAGE, { slug: '' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Adresa nu poate fi goală.');
      expect(poolQuery.mock.calls.some(([sql]) => /UPDATE projects/.test(sql))).toBe(false);
    });

    it('still generates the slug when POST sends an empty one', async () => {
      const res = await call('POST', '/', MANAGE, { title: 'Clădirea nouă', slug: '', visibility: 'draft', status: 'active' });
      expect(res.status).toBe(201);
      expect(res.body.data.slug).toBe('cladirea-noua');
    });

    const TOO_MANY_BRICKS = 'Valoarea unei cărămizi e prea mică pentru această sumă (maximum 120 de cărămizi).';

    it('rejects a brick wall with more than 120 bricks on POST', async () => {
      const res = await call('POST', '/1/stages', MANAGE, {
        title: 'Fundația', targetMode: 'fixed', targetAmount: 1000000, displayStyle: 'bricks', brickValue: 1000,
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(TOO_MANY_BRICKS);
    });

    it('accepts exactly 120 bricks and the seed stage (20.000 lei / 1.000 lei)', async () => {
      for (const [targetAmount, brickValue] of [[120000, 1000], [20000, 1000]]) {
        const res = await call('POST', '/1/stages', MANAGE, {
          title: 'Fundația', targetMode: 'fixed', targetAmount, displayStyle: 'bricks', brickValue,
        });
        expect(res.status).not.toBe(400);
      }
    });

    it('checks the brick count on the merged stage for PUT', async () => {
      state.stageOverrides = { target_mode: 'fixed', target_amount: '500000.00', display_style: 'bar' };
      const res = await call('PUT', '/1/stages/4', MANAGE, { displayStyle: 'bricks' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(TOO_MANY_BRICKS);
    });

    it('rejects non-numeric ids', async () => {
      expect((await call('GET', '/abc', ['view_projects'])).status).toBe(400);
      expect((await call('PUT', '/1/stages/x', MANAGE, { isPublic: true })).status).toBe(400);
      expect((await call('GET', '/1abc', ['view_projects'])).status).toBe(400);
    });

    it('rejects threshold amounts with more than 2 decimals', async () => {
      const res = await call('POST', '/1/stages', MANAGE, {
        title: 'Fundația', targetMode: 'open', thresholds: [{ amount: 10.001, label: 'A' }],
      });
      expect(res.status).toBe(400);
    });

    it('rejects targetAmount above the maximum', async () => {
      const res = await call('POST', '/1/stages', MANAGE, {
        title: 'Fundația', targetMode: 'fixed', targetAmount: 10000000.01,
      });
      expect(res.status).toBe(400);
    });

    it('rejects brickValue above the maximum', async () => {
      const res = await call('POST', '/1/stages', MANAGE, {
        title: 'Fundația', targetMode: 'open', displayStyle: 'bricks', brickValue: 10000001,
      });
      expect(res.status).toBe(400);
    });
  });
});
