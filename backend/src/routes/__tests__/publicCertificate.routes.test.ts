vi.mock('../../services/approvalNotifier', async original => ({ ...await original<object>(), notifyApprovers: vi.fn(), notifyApplicant: vi.fn() }));
import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, clientQuery, connect, createPublicRequest, state } = vi.hoisted(() => ({
  poolQuery: vi.fn(),
  clientQuery: vi.fn(),
  connect: vi.fn(),
  createPublicRequest: vi.fn(),
  state: {
    schoolVerifications: [] as Array<{ contact: string; channel: 'email' | 'phone' }>,
    linkedChild: true,
    previousRequests: [] as Array<{ notes: string }>,
    submitVerifications: [] as Array<{ contact: string; channel: 'email' | 'phone' }>,
    historyQueryParams: [] as unknown[],
    rateLimitHits: 1,
  },
}));

vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect },
}));

vi.mock('../../services/EmailService', () => ({
  EmailService: class {
    sendCertificateVerificationCode = vi.fn();
  },
}));

vi.mock('../../utils/smsService', () => ({
  smsService: { sendVerificationCode: vi.fn() },
}));

vi.mock('../../repositories/CertificateRepository', () => ({
  CertificateRepository: class {
    createPublicRequest = createPublicRequest;
  },
}));

import publicCertificateRoutes from '../publicCertificate.routes';

const app = express();
app.use(express.json());
app.use('/certificates/public', publicCertificateRoutes);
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

const post = async (path: string, body: Record<string, unknown>) => {
  const response = await fetch(`${baseUrl}/certificates/public${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { response, body: await response.json() };
};

describe('public certificate API authorization', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    state.schoolVerifications = [];
    state.linkedChild = true;
    state.previousRequests = [];
    state.submitVerifications = [];
    state.historyQueryParams = [];
    state.rateLimitHits = 1;
    connect.mockResolvedValue({ query: clientQuery, release: vi.fn() });
    poolQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('INSERT INTO public_api_rate_limits')) {
        return { rows: [{ request_count: state.rateLimitHits, window_started_at: new Date() }] };
      }
      if (sql.includes('SELECT contact, channel')) {
        return { rows: state.schoolVerifications };
      }
      if (sql.includes('allowed_children')) {
        return { rows: [{ allowed: state.linkedChild }] };
      }
      if (sql.includes('SELECT notes')) {
        state.historyQueryParams = params;
        return { rows: state.previousRequests };
      }
      return { rows: [] };
    });
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('UPDATE certificate_request_verifications')) {
        return { rows: state.submitVerifications };
      }
      return { rows: [] };
    });
    createPublicRequest.mockResolvedValue({ id: 314 });
  });

  it('rejects missing and malformed prefill tokens before looking up child data', async () => {
    const missing = await post('/requests/school-prefill', { childName: 'Maria Florescu' });
    const invalid = await post('/requests/school-prefill', {
      verificationToken: 'not-a-token',
      childName: 'Maria Florescu',
    });

    expect(missing.response.status).toBe(400);
    expect(invalid.response.status).toBe(400);
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('SELECT contact, channel'), expect.anything());
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('SELECT notes'), expect.anything());
  });

  it('rejects an unknown but correctly formatted prefill token', async () => {
    const result = await post('/requests/school-prefill', {
      verificationToken: 'a'.repeat(64),
      childName: 'Maria Florescu',
    });

    expect(result.response.status).toBe(400);
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('verification_token_hash = $1'),
      [expect.any(String)]
    );
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('SELECT notes'), expect.anything());
  });

  it.each(['expired', 'consumed'])('rejects a %s verification token for school prefill', async () => {
    const result = await post('/requests/school-prefill', {
      verificationToken: 'a'.repeat(64),
      childName: 'Maria Florescu',
    });

    expect(result.response.status).toBe(400);
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('expires_at > CURRENT_TIMESTAMP'),
      [expect.any(String)]
    );
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('consumed_at IS NULL'),
      [expect.any(String)]
    );
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('allowed_children'), expect.anything());
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('SELECT notes'), expect.anything());
  });

  it('does not return school history for a child outside the verified contact relationship', async () => {
    state.schoolVerifications = [{ contact: 'parent@example.ro', channel: 'email' }];
    state.linkedChild = false;

    const result = await post('/requests/school-prefill', {
      verificationToken: 'a'.repeat(64),
      childName: 'Unrelated Child',
    });

    expect(result.response.status).toBe(400);
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('SELECT notes'), expect.anything());
  });

  it('returns only school history scoped to the linked child and verified contact', async () => {
    state.schoolVerifications = [{ contact: 'parent@example.ro', channel: 'email' }];
    state.previousRequests = [{
      notes: JSON.stringify({ childName: 'Maria Florescu', schoolName: 'Școala Gimnazială nr. 5' }),
    }];

    const result = await post('/requests/school-prefill', {
      verificationToken: 'a'.repeat(64),
      childName: 'Maria Florescu',
    });

    expect(result.response.status).toBe(200);
    expect(result.body).toMatchObject({ data: { schoolName: 'Școala Gimnazială nr. 5' } });
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('matching_members'),
      ['parent@example.ro', 'Maria Florescu']
    );
    expect(state.historyQueryParams).toEqual(['parent@example.ro', 'email']);
  });

  it('uses the shared persisted rate-limit bucket before processing a public request', async () => {
    state.rateLimitHits = 31;

    const result = await post('/requests/school-prefill', {
      verificationToken: 'a'.repeat(64),
      childName: 'Maria Florescu',
    });

    expect(result.response.status).toBe(429);
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT (route_key, ip_hash)'),
      ['certificate-school-prefill', expect.any(String), 15 * 60 * 1000, 31]
    );
    expect(poolQuery).not.toHaveBeenCalledWith(expect.stringContaining('SELECT contact, channel'), expect.anything());
  });

  it('rejects missing, malformed, and unknown tokens for public request submission', async () => {
    const validBody = {
      certificateType: 'sunday_school_initial',
      applicantName: 'Ana Florescu',
      childName: 'Maria Florescu',
      schoolName: 'Școala Gimnazială nr. 5',
      className: 'a V-a B',
      privacyNoticeAccepted: true,
    };
    const missing = await post('/requests', validBody);
    const malformed = await post('/requests', {
      ...validBody,
      verificationToken: 'not-a-token',
    });
    const unknown = await post('/requests', {
      ...validBody,
      verificationToken: 'a'.repeat(64),
    });

    expect(missing.response.status).toBe(400);
    expect(malformed.response.status).toBe(400);
    expect(unknown.response.status).toBe(400);
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('verification_token_hash = $1'),
      [expect.any(String)]
    );
    expect(createPublicRequest).not.toHaveBeenCalled();
  });

  it.each(['expired', 'consumed'])('rejects a %s verification token for request submission', async () => {
    const result = await post('/requests', {
      verificationToken: 'b'.repeat(64),
      certificateType: 'sunday_school_initial',
      applicantName: 'Ana Florescu',
      childName: 'Maria Florescu',
      schoolName: 'Școala Gimnazială nr. 5',
      className: 'a V-a B',
      privacyNoticeAccepted: true,
    });

    expect(result.response.status).toBe(400);
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('verified_at > CURRENT_TIMESTAMP - INTERVAL \'30 minutes\''),
      [expect.any(String)]
    );
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('expires_at > CURRENT_TIMESTAMP'),
      [expect.any(String)]
    );
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('consumed_at IS NULL'),
      [expect.any(String)]
    );
    expect(createPublicRequest).not.toHaveBeenCalled();
  });

  it('submits a valid token request using the verified contact', async () => {
    state.submitVerifications = [{ contact: 'parent@example.ro', channel: 'email' }];

    const result = await post('/requests', {
      verificationToken: 'a'.repeat(64),
      certificateType: 'sunday_school_initial',
      applicantName: 'Ana Florescu',
      childName: 'Maria Florescu',
      schoolName: 'Școala Gimnazială nr. 5',
      className: 'a V-a B',
      privacyNoticeAccepted: true,
    });

    expect(result.response.status).toBe(201);
    expect(createPublicRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        contact: 'parent@example.ro',
        contactMethod: 'email',
      }),
      expect.anything()
    );
  });

  describe('several children in one request', () => {
    const child = (name: string, extra: Record<string, unknown> = {}) => ({
      childName: name, schoolName: 'Școala Gimnazială nr. 5', className: 'a V-a B', ...extra,
    });
    const submit = (body: Record<string, unknown>) => post('/requests', {
      verificationToken: 'a'.repeat(64),
      certificateType: 'sunday_school_initial',
      applicantName: 'Ana Florescu',
      privacyNoticeAccepted: true,
      ...body,
    });

    beforeEach(() => {
      state.submitVerifications = [{ contact: '+40712345678', channel: 'phone' }];
      let id = 400;
      createPublicRequest.mockImplementation(async () => ({ id: ++id }));
    });

    it('creates one request per child with a single use of the verification', async () => {
      const result = await submit({ children: [child('Maria Florescu'), child('Andrei Florescu'), child('Ioana Florescu')] });

      expect(result.response.status).toBe(201);
      expect(result.body.data).toEqual({ reference: 401, references: [401, 402, 403] });
      expect(createPublicRequest).toHaveBeenCalledTimes(3);
      const consumed = clientQuery.mock.calls.filter(([sql]) => String(sql).includes('SET consumed_at'));
      expect(consumed).toHaveLength(1);
      const notes = createPublicRequest.mock.calls.map(([data]) => JSON.parse(data.notes));
      expect(notes.map(note => note.childName)).toEqual(['Maria Florescu', 'Andrei Florescu', 'Ioana Florescu']);
      expect(notes[0].siblings).toEqual(['Andrei Florescu', 'Ioana Florescu']);
      expect(createPublicRequest.mock.calls.every(([data]) => data.contact === '+40712345678')).toBe(true);
    });

    it('saves nothing when one child fails, so the verification can be used again', async () => {
      createPublicRequest
        .mockResolvedValueOnce({ id: 1 })
        .mockRejectedValueOnce(new Error('insert failed'));

      const result = await submit({ children: [child('Maria Florescu'), child('Andrei Florescu')] });

      expect(result.response.status).toBe(500);
      expect(clientQuery.mock.calls.map(([sql]) => String(sql))).toContain('ROLLBACK');
      expect(clientQuery.mock.calls.map(([sql]) => String(sql))).not.toContain('COMMIT');
    });

    it.each([
      ['no children', { children: [] }],
      ['more than five', { children: Array.from({ length: 6 }, (_, i) => child(`Copil Florescu ${i}`)) }],
      ['the same child twice', { children: [child('Maria Florescu'), child(' maria florescu ')] }],
      ['a child without a school', { children: [child('Maria Florescu'), child('Andrei Florescu', { schoolName: '' })] }],
      ['grades on a certificate without grades', { children: [child('Maria Florescu', { grades: [{ date: '2026-09-15', grade: '10' }] })] }],
      ['a child that is not an object', { children: ['Maria Florescu'] }],
    ])('rejects %s without using the verification', async (_label, body) => {
      const result = await submit(body);

      expect(result.response.status).toBe(400);
      expect(createPublicRequest).not.toHaveBeenCalled();
      expect(clientQuery).not.toHaveBeenCalledWith(expect.stringContaining('SET consumed_at'), expect.anything());
    });

    it('requires grades for every child on a certificate with grades', async () => {
      const result = await submit({
        certificateType: 'sunday_school',
        children: [
          child('Maria Florescu', { grades: [{ date: '2026-09-15', grade: '10' }] }),
          child('Andrei Florescu'),
        ],
      });

      expect(result.response.status).toBe(400);
      expect(result.body.message).toContain('Andrei Florescu');
      expect(createPublicRequest).not.toHaveBeenCalled();
    });
  });
});
