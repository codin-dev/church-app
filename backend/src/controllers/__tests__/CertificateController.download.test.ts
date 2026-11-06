import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  getCertificateById: vi.fn(),
  getRequestById: vi.fn(),
  isCertificateOwner: vi.fn(),
  streamCertificate: vi.fn(),
  streamRequestPdf: vi.fn(),
}));
vi.mock('../../services/CertificateService', () => ({
  CertificateService: vi.fn(function CertificateService() { return service; }),
}));

import { CertificateController } from '../CertificateController';

const stream = { pipe: vi.fn() };

const member = { id: 50, email: 'm@x.ro', roles: ['member'], permissions: ['view_certificates'] };
const secretary = { id: 51, email: 's@x.ro', roles: ['secretary'], permissions: ['view_certificates', 'issue_certificates'] };
const admin = { id: 1, email: 'a@x.ro', roles: ['admin'], permissions: [] };

async function call(handler: 'downloadCertificate' | 'downloadRequest', user: object) {
  const controller = new CertificateController();
  const res = { setHeader: vi.fn() };
  const next = vi.fn();
  controller[handler]({ params: { id: '7' }, user } as never, res as never, next);
  // asyncHandler does not return its promise; let it settle.
  await new Promise(resolve => setImmediate(resolve));
  return next;
}

describe('certificate downloads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.getCertificateById.mockResolvedValue({ id: 7, request_id: 3, certificate_number: 'A1' });
    service.getRequestById.mockResolvedValue({ id: 3 });
    service.isCertificateOwner.mockResolvedValue(false);
    stream.pipe.mockClear();
    service.streamCertificate.mockResolvedValue(stream);
    service.streamRequestPdf.mockResolvedValue(stream);
  });

  it.each(['downloadCertificate', 'downloadRequest'] as const)('%s refuses a plain member who does not own it', async handler => {
    const next = await call(handler, member);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('Nu aveți permisiunea') }));
  });

  it.each(['downloadCertificate', 'downloadRequest'] as const)('%s lets certificate staff and the admin through', async handler => {
    expect(await call(handler, secretary)).not.toHaveBeenCalled();
    expect(await call(handler, admin)).not.toHaveBeenCalled();
    expect(stream.pipe).toHaveBeenCalledTimes(2);
  });
});
