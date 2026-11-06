import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { reissueCertificate, currentUser } = vi.hoisted(() => ({
  reissueCertificate: vi.fn(),
  currentUser: { value: null as null | { id: number; email: string; roles: string[]; permissions: string[] } },
}));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../services/CertificateService', () => ({ CertificateService: class {} }));
vi.mock('../../services/CertificateReissueService', () => ({
  CertificateReissueService: class { reissueCertificate = reissueCertificate; },
}));
vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>('../../middleware/auth');
  return {
    ...actual,
    authenticate: (req: Request & { user?: unknown }, _res: Response, next: NextFunction) => {
      req.user = currentUser.value ?? undefined;
      next();
    },
  };
});

import certificateRoutes from '../certificate.routes';

const app = express();
app.use(express.json());
app.use('/certificates', certificateRoutes);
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

const asUser = (permissions: string[]) => {
  currentUser.value = { id: 7, email: 'a@b.ro', roles: ['member'], permissions };
};
const reissue = (id: string) => fetch(`${baseUrl}/certificates/${id}/reissue`, { method: 'POST' });

describe('POST /certificates/:id/reissue', () => {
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
    currentUser.value = null;
  });

  it('requires approve_certificates', async () => {
    asUser(['view_certificates']);
    const response = await reissue('9');
    expect(response.status).toBe(403);
    expect(reissueCertificate).not.toHaveBeenCalled();
  });

  it('rejects an invalid id', async () => {
    asUser(['approve_certificates']);
    const response = await reissue('abc');
    expect(response.status).toBe(400);
    expect(reissueCertificate).not.toHaveBeenCalled();
  });

  it('re-issues the certificate as the authenticated user', async () => {
    asUser(['approve_certificates']);
    reissueCertificate.mockResolvedValue({ request: { id: 42 }, certificate: { id: 9, certificate_number: '163' } });

    const response = await reissue('9');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      message: 'Adeverință emisă din nou cu număr nou',
      data: { request: { id: 42 }, certificate: { id: 9, certificate_number: '163' } },
    });
    expect(reissueCertificate).toHaveBeenCalledWith(9, 7);
  });

  it('passes the service refusal through with its Romanian message', async () => {
    asUser(['approve_certificates']);
    const { ValidationError } = await import('../../utils/errors');
    reissueCertificate.mockRejectedValue(new ValidationError('Adeverința are deja un număr valid. Folosește «Regenerează».'));

    const response = await reissue('9');

    expect(response.status).toBe(400);
    expect((await response.json()).message).toBe('Adeverința are deja un număr valid. Folosește «Regenerează».');
  });

  it('answers 409 when another re-issue won', async () => {
    asUser(['approve_certificates']);
    const { ConflictError } = await import('../../utils/errors');
    reissueCertificate.mockRejectedValue(new ConflictError('Adeverința a fost deja emisă din nou'));

    const response = await reissue('9');

    expect(response.status).toBe(409);
    expect((await response.json()).message).toBe('Adeverința a fost deja emisă din nou');
  });
});
