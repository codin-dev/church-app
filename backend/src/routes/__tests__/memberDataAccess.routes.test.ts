import { AddressInfo } from 'net';
import { existsSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The signed-in user (id 7) is member 5; member 9 is somebody else
const OWN_MEMBER = 5;
const OTHER_MEMBER = 9;

const mocks = vi.hoisted(() => ({
  currentUser: { value: null as null | { id: number; email: string; roles: string[]; permissions: string[] } },
  ownMember: (memberId: number, userId: number) => Promise.resolve(userId === 7 && memberId === 5),
  getMembers: vi.fn(),
  getRequestsByUserId: vi.fn(),
  requestCertificate: vi.fn(),
  generateMemberReport: vi.fn(),
}));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/DocumentService', () => ({
  DocumentService: class {
    getMemberDocuments = async (memberId: number) => [{ id: 1, member_id: memberId }];
    getMemberDocumentsByCategory = async (memberId: number) => [{ id: 1, member_id: memberId }];
    getDocument = async (id: number) => ({ id, member_id: id === 1 ? 5 : 9 });
    getDocumentUrl = async () => '/download';
    isDocumentOwner = mocks.ownMember;
  },
}));
vi.mock('../../services/CertificateService', () => ({
  CertificateService: class {
    getRequestsByUserId = mocks.getRequestsByUserId;
    requestCertificate = mocks.requestCertificate;
    isOwnMember = mocks.ownMember;
    getCertificateById = async (id: number) => ({ id, request_id: id });
    isCertificateOwner = async (requestId: number) => requestId === 1;
    getMemberCertificates = async () => [];
  },
}));
vi.mock('../../services/CertificateReissueService', () => ({ CertificateReissueService: class {} }));
vi.mock('../../services/MemberService', () => ({
  MemberService: class { getMembers = mocks.getMembers; },
}));
vi.mock('../../services/ReportService', () => ({
  ReportService: class {
    generateMemberReport = mocks.generateMemberReport;
    generateEnhancedMemberExport = mocks.generateMemberReport;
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

import documentRoutes from '../document.routes';
import certificateRoutes from '../certificate.routes';
import memberRoutes from '../member.routes';
import reportRoutes from '../report.routes';

const app = express();
app.use(express.json());
app.use('/api', documentRoutes);
app.use('/certificates', certificateRoutes);
app.use('/members', memberRoutes);
app.use('/reports', reportRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const asUser = (permissions: string[]) => {
  mocks.currentUser.value = { id: 7, email: 'member@example.test', roles: ['member'], permissions };
};
const get = (path: string) => fetch(`${baseUrl}${path}`);
const post = (path: string, body: unknown) => fetch(`${baseUrl}${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

beforeAll(() => {
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));
beforeEach(() => {
  mocks.requestCertificate.mockReset().mockResolvedValue({ id: 3 });
  mocks.generateMemberReport.mockReset();
});

describe('member documents', () => {
  it('a member lists their own documents, not another member\'s', async () => {
    asUser([]);
    expect((await get(`/api/members/${OWN_MEMBER}/documents`)).status).toBe(200);
    expect((await get(`/api/members/${OTHER_MEMBER}/documents`)).status).toBe(403);
    expect((await get(`/api/members/${OTHER_MEMBER}/documents?category=acte_identitate`)).status).toBe(403);
  });

  it('a member reads their own document, not another member\'s', async () => {
    asUser([]);
    expect((await get('/api/documents/1')).status).toBe(200);
    expect((await get('/api/documents/2')).status).toBe(403);
  });

  it('manage_documents reads every member\'s documents', async () => {
    asUser(['manage_documents']);
    expect((await get(`/api/members/${OTHER_MEMBER}/documents`)).status).toBe(200);
    expect((await get('/api/documents/2')).status).toBe(200);
  });
});

describe('certificates', () => {
  it('a member files a request only for themselves', async () => {
    asUser(['view_certificates']);
    expect((await post('/certificates/requests', { memberId: OTHER_MEMBER, certificateType: 'membership' })).status).toBe(403);
    expect(mocks.requestCertificate).not.toHaveBeenCalled();
    expect((await post('/certificates/requests', { memberId: OWN_MEMBER, certificateType: 'membership' })).status).toBe(201);
  });

  it('certificate staff file a request for any member', async () => {
    asUser(['issue_certificates']);
    expect((await post('/certificates/requests', { memberId: OTHER_MEMBER, certificateType: 'membership' })).status).toBe(201);
  });

  it('a member reads their own issued certificate and list, not another member\'s', async () => {
    asUser(['view_certificates']);
    expect((await get('/certificates/issued/1')).status).toBe(200);
    expect((await get('/certificates/issued/2')).status).toBe(403);
    expect((await get(`/certificates/issued/member/${OWN_MEMBER}`)).status).toBe(200);
    expect((await get(`/certificates/issued/member/${OTHER_MEMBER}`)).status).toBe(403);
  });

  it('certificate staff read any member\'s certificates', async () => {
    asUser(['view_certificates', 'approve_certificates']);
    expect((await get('/certificates/issued/2')).status).toBe(200);
    expect((await get(`/certificates/issued/member/${OTHER_MEMBER}`)).status).toBe(200);
  });
});

describe('report files', () => {
  it('a member list file needs export_data, not only generate_reports', async () => {
    asUser(['generate_reports']);
    expect((await get('/reports/members')).status).toBe(403);
    for (const path of ['/reports/families', '/reports/members/enhanced-export', '/reports/birthdays?month=1',
      '/reports/growth?startDate=2026-01-01&endDate=2026-02-01']) {
      expect((await get(path)).status, path).toBe(403);
    }
  });

  it('sends the file to who may export, then deletes it from the server', async () => {
    asUser(['generate_reports', 'export_data']);
    const file = join(mkdtempSync(join(tmpdir(), 'report-')), 'members.csv');
    writeFileSync(file, 'name\nTest\n');
    mocks.generateMemberReport.mockResolvedValue(file);
    const response = await get('/reports/members?format=csv');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Test');
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });
});

describe('private filters', () => {
  it('keeps certificate searches scoped to the signed-in member', async () => {
    asUser([]);
    expect((await get('/certificates/requests?certificateType=membership')).status).toBe(400);
    expect((await post('/certificates/requests/search', { certificateType: 'invalid' })).status).toBe(400);
    expect((await post('/certificates/requests/search', { certificateType: 'membership', status: 'pending' })).status).toBe(200);
    expect(mocks.getRequestsByUserId).toHaveBeenCalledWith(7, 'pending', 'membership');
  });

  it('preserves member access checks, pagination and typed filters', async () => {
    asUser([]);
    expect((await post('/members/search', {})).status).toBe(403);
    asUser(['view_members']);
    expect((await get('/members?limit=500')).status).toBe(200);
    expect((await get('/members?search=Test')).status).toBe(400);
    expect((await post('/members/search', { gender: 'invalid' })).status).toBe(400);
    expect((await post('/members/search', { search: ['Test'] })).status).toBe(400);
    expect((await post('/members/search', {
      search: 'Test', gender: 'F', tags: '1,2', isRegistered: false, page: 2, limit: 10, includeRoles: true,
    })).status).toBe(200);
    expect(mocks.getMembers).toHaveBeenLastCalledWith(expect.objectContaining({
      search: 'Test', gender: 'F', tagIds: [1, 2], isRegistered: false,
    }), 2, 10, 'full_name', 'ASC', true);
  });

  it('accepts inactive only as a validated member list filter with view access', async () => {
    asUser([]);
    expect((await post('/members/search', { memberStatus: 'inactive' })).status).toBe(403);
    asUser(['view_members']);
    expect((await post('/members/search', { memberStatus: 'inactive' })).status).toBe(200);
    expect(mocks.getMembers).toHaveBeenLastCalledWith(expect.objectContaining({ memberStatus: 'inactive' }), 1, 20, 'full_name', 'ASC', false);
    expect((await post('/members/search', { memberStatus: 'unknown' })).status).toBe(400);
  });

  it.each(['/reports/members', '/reports/members/enhanced-export'])('protects filtered exports at %s', async path => {
    asUser(['generate_reports']);
    expect((await post(path, {})).status).toBe(403);
    asUser(['export_data']);
    expect((await get(path + '?gender=M')).status).toBe(400);
    expect((await post(path + '?search=Test', {})).status).toBe(400);
    expect((await post(path, { format: 'invalid' })).status).toBe(400);
    const file = join(mkdtempSync(join(tmpdir(), 'report-')), 'members.csv');
    writeFileSync(file, 'name\nTest\n');
    mocks.generateMemberReport.mockResolvedValue(file);
    const res = await post(path, { format: 'csv', gender: 'M', search: 'Test', tags: '1,2' });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Test');
    expect(mocks.generateMemberReport).toHaveBeenLastCalledWith(expect.objectContaining({
      gender: 'M', search: 'Test', ...(path.endsWith('enhanced-export') ? { tagIds: [1, 2] } : {}),
    }), 'csv');
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });
});
