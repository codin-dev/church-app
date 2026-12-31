import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  currentUser: { value: null as null | { id: number; email: string; roles: string[]; permissions: string[] } },
}));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/MemberUpdateRequestTemplateService', () => ({
  MemberUpdateRequestTemplateService: class {
    list = async () => ({ templates: [], fields: [] });
    save = async () => undefined;
    reset = async () => undefined;
    preview = async () => ({ subject: null, body: 'x' });
  },
}));
vi.mock('../../services/MemberUpdateRequestService', () => ({
  MemberUpdateRequestService: class {
    context = async () => ({ variant: 'no_account', channels: [] });
    send = async () => ({ results: { whatsapp: 'opened' }, tagged: true });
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

import routes from '../memberUpdateRequest.routes';

const app = express();
app.use(express.json());
app.use('/api', routes);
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

describe('member update request template routes', () => {
  const templateCalls = () => [
    call('GET', '/member-update-request-templates'),
    call('PUT', '/member-update-request-templates/short_no_account', { body: 'x' }),
    call('POST', '/member-update-request-templates/short_no_account/reset'),
    call('POST', '/member-update-request-templates/short_no_account/preview', { body: 'x' }),
  ];

  it('only manage_members edits the texts', async () => {
    asUser(['view_members', 'edit_members']);
    expect((await Promise.all(templateCalls())).map(r => r.status)).toEqual([403, 403, 403, 403]);
    asUser([]);
    expect((await Promise.all(templateCalls())).map(r => r.status)).toEqual([403, 403, 403, 403]);
    asUser(['manage_members']);
    expect((await Promise.all(templateCalls())).map(r => r.status)).toEqual([200, 200, 200, 200]);
  });
});

describe('member update request routes', () => {
  it('only edit_members reads the request and sends it', async () => {
    asUser(['view_members']);
    expect((await call('GET', '/members/5/update-request')).status).toBe(403);
    expect((await call('POST', '/members/5/update-request', { channels: ['whatsapp'] })).status).toBe(403);
    asUser(['view_members', 'edit_members']);
    expect((await call('GET', '/members/5/update-request')).status).toBe(200);
    const sent = await call('POST', '/members/5/update-request', { channels: ['whatsapp'] });
    expect(sent.status).toBe(200);
    expect(await sent.json()).toMatchObject({ message: 'Cererea a fost procesată', data: { tagged: true } });
  });

  it('refuses unknown channels, an empty list and ids the database cannot hold', async () => {
    asUser(['view_members', 'edit_members']);
    expect((await call('POST', '/members/5/update-request', { channels: ['fax'] })).status).toBe(400);
    expect((await call('POST', '/members/5/update-request', { channels: [] })).status).toBe(400);
    expect((await call('POST', '/members/5/update-request', {})).status).toBe(400);
    expect((await call('GET', '/members/3000000000/update-request')).status).toBe(400);
  });
});
