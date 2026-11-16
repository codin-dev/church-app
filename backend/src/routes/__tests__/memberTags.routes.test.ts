import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  currentUser: { value: null as null | { id: number; email: string; roles: string[]; permissions: string[] } },
}));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/MemberTagService', () => ({
  MemberTagService: class {
    list = async () => [];
    create = async (name: string) => ({ id: 3, name, systemKey: null, memberCount: 0 });
    rename = async (id: number, name: string) => ({ id, name, systemKey: null, memberCount: 0 });
    remove = async () => ({ removedFrom: 0 });
    tagsOfMember = async () => [];
    setMemberTags = async () => [];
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

import memberTagRoutes from '../memberTag.routes';

const app = express();
app.use(express.json());
app.use('/api', memberTagRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;
const asUser = (permissions: string[]) => {
  mocks.currentUser.value = { id: 7, email: 'staff@example.test', roles: ['member'], permissions };
};
const call = (method: string, path: string, body?: unknown) => fetch(`${baseUrl}/api${path}`, {
  method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
});

beforeAll(() => {
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

describe('member tag routes', () => {
  it('view_members reads tags but changes nothing', async () => {
    asUser(['view_members']);
    expect((await call('GET', '/member-tags')).status).toBe(200);
    expect((await call('GET', '/members/5/tags')).status).toBe(200);
    expect((await call('POST', '/member-tags', { name: 'Vizită' })).status).toBe(403);
    expect((await call('PUT', '/members/5/tags', { tagIds: [1] })).status).toBe(403);
  });

  it('a member without view_members cannot read tags', async () => {
    asUser([]);
    expect((await call('GET', '/member-tags')).status).toBe(403);
    expect((await call('GET', '/members/5/tags')).status).toBe(403);
  });

  it('edit_members puts tags and creates them, but does not rename or delete', async () => {
    asUser(['view_members', 'edit_members']);
    expect((await call('POST', '/member-tags', { name: 'Vizită' })).status).toBe(201);
    expect((await call('PUT', '/members/5/tags', { tagIds: [1, 2] })).status).toBe(200);
    expect((await call('PUT', '/member-tags/3', { name: 'Alta' })).status).toBe(403);
    expect((await call('DELETE', '/member-tags/3')).status).toBe(403);
  });

  it('manage_members renames and deletes tags', async () => {
    asUser(['view_members', 'manage_members']);
    expect((await call('PUT', '/member-tags/3', { name: 'Alta' })).status).toBe(200);
    expect((await call('DELETE', '/member-tags/3')).status).toBe(200);
  });

  it('refuses tag ids that are not whole numbers', async () => {
    asUser(['view_members', 'edit_members']);
    expect((await call('PUT', '/members/5/tags', { tagIds: ['x'] })).status).toBe(400);
    expect((await call('PUT', '/members/5/tags', {})).status).toBe(400);
  });

  it('refuses ids above what the database can hold, instead of failing', async () => {
    asUser(['view_members', 'edit_members', 'manage_members']);
    expect((await call('PUT', '/members/5/tags', { tagIds: [3000000000] })).status).toBe(400);
    expect((await call('PUT', '/members/3000000000/tags', { tagIds: [1] })).status).toBe(400);
    expect((await call('GET', '/members/3000000000/tags')).status).toBe(400);
    expect((await call('DELETE', '/member-tags/3000000000')).status).toBe(400);
  });
});
