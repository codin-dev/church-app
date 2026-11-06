import { beforeEach, describe, expect, it, vi } from 'vitest';

const { certRepo, registryRepo, cancelSystem, client, generateFromTemplate, unlink, poolQuery } = vi.hoisted(() => ({
  certRepo: {
    findRequestById: vi.fn(), issueRequest: vi.fn(), rejectRequest: vi.fn(),
    findCertificateByRequestId: vi.fn(), findCertificateById: vi.fn(), updateRequestNotes: vi.fn(),
    updateCertificateFilePath: vi.fn(), getNextRegistryNumber: vi.fn(),
  },
  registryRepo: { allocate: vi.fn(), findBySource: vi.fn() },
  cancelSystem: vi.fn(),
  client: { query: vi.fn() },
  generateFromTemplate: vi.fn(),
  unlink: vi.fn(),
  poolQuery: vi.fn(),
}));

vi.mock('../../repositories/CertificateRepository', () => ({
  CertificateRepository: class { constructor() { return certRepo; } },
}));
vi.mock('../../repositories/RegistryRepository', () => ({
  RegistryRepository: class { constructor() { return registryRepo; } },
}));
vi.mock('../RegistryService', () => ({
  RegistryService: class { cancelSystem = cancelSystem; },
}));
vi.mock('../../access/transaction', () => ({
  inTransaction: (work: (c: unknown) => unknown) => work(client),
}));
vi.mock('../../repositories/MemberRepository', () => ({ MemberRepository: class {} }));
vi.mock('../MemberService', () => ({ MemberService: class { updateMemberStatus = vi.fn(); } }));
vi.mock('../SettingsService', () => ({
  SettingsService: class { getSettings = vi.fn().mockResolvedValue({ church_name: 'Biserica', church_address: 'Adresa' }); },
}));
vi.mock('../EmailService', () => ({
  EmailService: class { sendCertificateReadyEmail = vi.fn().mockResolvedValue(undefined); },
}));
vi.mock('../pushNotifications', () => ({ pushNotifications: { certificateRequested: vi.fn() } }));
vi.mock('../../utils/smsService', () => ({ smsService: { sendMessage: vi.fn() } }));
vi.mock('../../utils/pdfGenerator', () => ({ pdfGenerator: { generateFromTemplate } }));
vi.mock('../CertificateTemplateService', () => ({
  CertificateTemplateService: class {
    get = vi.fn().mockResolvedValue({
      title: 'ADEVERINȚĂ', bodyMale: '<p>Fratele</p>', bodyFemale: '<p>Sora</p>', signPastor: true, signSecretary: true, showStamp: true,
    });
  },
  bodyFor: (template: { bodyMale: string; bodyFemale: string }, gender: string | null) =>
    gender === 'F' ? template.bodyFemale : template.bodyMale,
}));
vi.mock('../../config/database', () => ({ pool: { query: poolQuery } }));
vi.mock('fs/promises', () => ({ default: { mkdir: vi.fn().mockResolvedValue(undefined), unlink } }));

import { CertificateService } from '../CertificateService';

const pendingRequest = (over: Record<string, unknown> = {}) => ({
  id: 42, member_id: 5, member_full_name: 'Ion Pop', certificate_type: 'membership',
  status: 'pending', request_source: 'member', notes: null, ...over,
});
const entry = (over: Record<string, unknown> = {}) => ({
  id: 100, number: 147, registeredOn: '2026-10-22', cancelledAt: null, ...over,
});
const certificate = { id: 9, request_id: 42, certificate_number: '148', file_path: '/x.pdf', issued_at: new Date() };

describe('CertificateService with the document registry', () => {
  const service = new CertificateService();

  beforeEach(() => {
    vi.clearAllMocks();
    poolQuery.mockResolvedValue({ rows: [] });
    unlink.mockResolvedValue(undefined);
    generateFromTemplate.mockResolvedValue(undefined);
    certRepo.findRequestById.mockResolvedValue(pendingRequest());
    registryRepo.allocate
      .mockResolvedValueOnce(entry({ id: 100, number: 147 }))
      .mockResolvedValueOnce(entry({ id: 101, number: 148 }));
    certRepo.issueRequest.mockResolvedValue({ request: pendingRequest({ status: 'issued' }), certificate });
  });

  it('approve allocates incoming then outgoing linked to it', async () => {
    await service.approveRequest(42, 7);

    expect(registryRepo.allocate).toHaveBeenNthCalledWith(1, client, {
      direction: 'in', category: 'certificate_request', subject: 'Cerere adeverință · Ion Pop',
      sourceType: 'certificate_request', sourceId: 42, createdBy: 7,
    }, expect.any(Date));
    expect(registryRepo.allocate).toHaveBeenNthCalledWith(2, client, {
      direction: 'out', category: 'certificate', subject: 'Adeverință confirmare membru · Ion Pop',
      sourceType: 'certificate', linkedEntryId: 100, createdBy: 7,
    }, expect.any(Date));
    expect(certRepo.issueRequest).toHaveBeenCalledWith(client, expect.objectContaining({
      id: 42, approvedBy: 7, certificateNumber: '148', registryEntryId: 101,
    }));
  });

  it('approve takes both numbers at the same instant', async () => {
    await service.approveRequest(42, 7);

    const [first, second] = registryRepo.allocate.mock.calls.map(call => call[2]);
    expect(first).toBeInstanceOf(Date);
    expect(second).toBe(first);
  });

  it('approve names the approver as the audit actor in the allocation and issue transactions', async () => {
    await service.approveRequest(42, 7);

    const actorCalls = client.query.mock.calls.filter(([sql]) => String(sql).includes("set_config('app.actor_user_id'"));
    expect(actorCalls).toHaveLength(2);
    for (const [, params] of actorCalls) expect(params).toEqual(['7', 'certificate']);
    const order = client.query.mock.invocationCallOrder;
    const actorOrder = client.query.mock.calls
      .map(([sql], i) => (String(sql).includes('set_config') ? order[i] : null))
      .filter((n): n is number => n !== null);
    expect(actorOrder[0]).toBeLessThan(registryRepo.allocate.mock.invocationCallOrder[0]);
    expect(actorOrder[1]).toBeLessThan(certRepo.issueRequest.mock.invocationCallOrder[0]);
    expect(actorOrder[1]).toBeGreaterThan(registryRepo.allocate.mock.invocationCallOrder[1]);
  });

  it('approve prints the outgoing number and its registry date in the PDF data', async () => {
    certRepo.findRequestById.mockResolvedValue(pendingRequest({ notes: '{"certificateDate":"01.01.2020","x":"y"}' }));

    await service.approveRequest(42, 7, { certificateDate: '01.01.2020', x: 'y' });

    const pdfData = generateFromTemplate.mock.calls[0][1];
    expect(pdfData.certificateNumber).toBe('148');
    expect(pdfData.certificateDate).toBe('22.10.2026');
    // The PDF prints the text written from the type's model, not raw request fields
    expect(pdfData.bodyHtml).toMatch(/^<p>/);
    const { notes } = certRepo.issueRequest.mock.calls[0][1];
    expect(JSON.parse(notes)).toEqual({ x: 'y' });
  });

  it('approve cancels only the outgoing number with "Eroare la generare" when the PDF fails', async () => {
    generateFromTemplate.mockRejectedValue(new Error('chromium crashed'));

    await expect(service.approveRequest(42, 7)).rejects.toThrow('chromium crashed');

    expect(cancelSystem).toHaveBeenCalledOnce();
    expect(cancelSystem).toHaveBeenCalledWith(client, [101], 'Eroare la generare');
    expect(cancelSystem.mock.calls[0][1]).not.toContain(100);
    expect(certRepo.issueRequest).not.toHaveBeenCalled();
  });

  it('approve cancels only the outgoing number and deletes the PDF when issuing fails', async () => {
    certRepo.issueRequest.mockRejectedValue(new Error('insert failed'));

    await expect(service.approveRequest(42, 7)).rejects.toThrow('insert failed');

    expect(cancelSystem).toHaveBeenCalledWith(client, [101], 'Eroare la generare');
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining('certificate_membership_5_'));
  });

  it('approve cancels the outgoing number as "already processed" when another approval won', async () => {
    certRepo.issueRequest.mockResolvedValue(null);

    await expect(service.approveRequest(42, 7)).rejects.toThrow('Cererea nu mai este în așteptare');

    expect(cancelSystem).toHaveBeenCalledOnce();
    expect(cancelSystem).toHaveBeenCalledWith(client, [101], 'Cererea fusese deja procesată');
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining('certificate_membership_5_'));
  });

  it('a retry after a failure reuses the incoming row and takes a fresh outgoing number', async () => {
    generateFromTemplate.mockRejectedValueOnce(new Error('chromium crashed'));
    await expect(service.approveRequest(42, 7)).rejects.toThrow('chromium crashed');

    // allocate is idempotent per source: the request's incoming row (100) comes back, the outgoing is new
    registryRepo.allocate
      .mockResolvedValueOnce(entry({ id: 100, number: 147 }))
      .mockResolvedValueOnce(entry({ id: 102, number: 149 }));
    await service.approveRequest(42, 7);

    const inCalls = registryRepo.allocate.mock.calls.filter(([, input]) => input.direction === 'in');
    expect(inCalls.map(([, input]) => input.sourceId)).toEqual([42, 42]);
    expect(registryRepo.allocate).toHaveBeenLastCalledWith(client, expect.objectContaining({
      direction: 'out', linkedEntryId: 100,
    }), expect.any(Date));
    expect(certRepo.issueRequest).toHaveBeenCalledWith(client, expect.objectContaining({
      certificateNumber: '149', registryEntryId: 102,
    }));
    expect(cancelSystem).toHaveBeenCalledOnce();
    expect(cancelSystem).toHaveBeenCalledWith(client, [101], 'Eroare la generare');
  });

  it('approve lets a closed-year error through without cancelling anything', async () => {
    registryRepo.allocate.mockReset().mockRejectedValue(new Error('Anul 2026 este închis.'));

    await expect(service.approveRequest(42, 7)).rejects.toThrow('Anul 2026 este închis.');

    expect(cancelSystem).not.toHaveBeenCalled();
    expect(generateFromTemplate).not.toHaveBeenCalled();
  });

  it('reject allocates only an incoming number', async () => {
    certRepo.rejectRequest.mockResolvedValue(pendingRequest({ status: 'rejected' }));

    await service.rejectRequest(42, 7, 'Date incomplete');

    expect(certRepo.rejectRequest).toHaveBeenCalledWith(42, 7, 'Date incomplete', client);
    expect(registryRepo.allocate).toHaveBeenCalledOnce();
    expect(registryRepo.allocate).toHaveBeenCalledWith(client, {
      direction: 'in', category: 'certificate_request', subject: 'Cerere adeverință · Ion Pop',
      sourceType: 'certificate_request', sourceId: 42, createdBy: 7,
    }, undefined);
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("set_config('app.actor_user_id'"), ['7', 'certificate']);
    expect(client.query.mock.invocationCallOrder[0]).toBeLessThan(certRepo.rejectRequest.mock.invocationCallOrder[0]);
  });

  it('reject does not allocate when the request is no longer pending', async () => {
    certRepo.rejectRequest.mockResolvedValue(null);

    await expect(service.rejectRequest(42, 7, 'Date incomplete')).rejects.toThrow('Cererea nu mai este în așteptare');

    expect(registryRepo.allocate).not.toHaveBeenCalled();
  });

  it('predicts next_number + 1 for a request without an incoming number', async () => {
    certRepo.getNextRegistryNumber.mockResolvedValue(148);
    registryRepo.findBySource.mockResolvedValue(null);

    await expect(service.getNextCertificateNumber(42)).resolves.toBe('149');

    expect(registryRepo.findBySource).toHaveBeenCalledWith('certificate_request', 42);
  });

  it('predicts next_number for a request that already has its incoming number', async () => {
    certRepo.getNextRegistryNumber.mockResolvedValue(148);
    registryRepo.findBySource.mockResolvedValue(entry({ id: 100, number: 147 }));

    await expect(service.getNextCertificateNumber(42)).resolves.toBe('148');
  });

  it('predicts next_number + 1 when the incoming number was cancelled (a new one is taken)', async () => {
    certRepo.getNextRegistryNumber.mockResolvedValue(148);
    registryRepo.findBySource.mockResolvedValue(entry({ id: 100, number: 147, cancelledAt: '2026-10-23T08:00:00Z' }));

    await expect(service.getNextCertificateNumber(42)).resolves.toBe('149');
  });

  it('regenerate keeps the number', async () => {
    certRepo.findRequestById.mockResolvedValue(pendingRequest({ status: 'issued' }));
    certRepo.findCertificateByRequestId.mockResolvedValue(certificate);
    certRepo.findCertificateById.mockResolvedValue(certificate);
    // Only the certificate's own row (source_type 'certificate', source_id = certificate id) carries its date
    registryRepo.findBySource.mockImplementation(async (sourceType: string, sourceId: number) =>
      sourceType === 'certificate' && sourceId === 9
        ? entry({ id: 101, number: 148, registeredOn: '2026-10-22' })
        : null);
    certRepo.findCertificateByRequestId.mockResolvedValue({ ...certificate, issued_at: new Date('2025-03-01T10:00:00Z') });

    await service.regenerateCertificate(42, 7, { certificateDate: '01.01.2020' });

    expect(registryRepo.findBySource).toHaveBeenCalledWith('certificate', 9);
    expect(registryRepo.allocate).not.toHaveBeenCalled();
    const pdfData = generateFromTemplate.mock.calls[0][1];
    expect(pdfData.certificateNumber).toBe('148');
    expect(pdfData.certificateDate).toBe('22.10.2026');
  });

  it('regenerate refuses a certificate whose number was cancelled', async () => {
    certRepo.findRequestById.mockResolvedValue(pendingRequest({ status: 'issued' }));
    certRepo.findCertificateByRequestId.mockResolvedValue(certificate);
    registryRepo.findBySource.mockResolvedValue(entry({ id: 101, number: 148, cancelledAt: '2026-10-23T08:00:00Z' }));

    await expect(service.regenerateCertificate(42, 7, { x: 'y' }))
      .rejects.toThrow('Numărul acestei adeverințe a fost anulat. Folosește «Emite din nou cu număr nou».');

    expect(generateFromTemplate).not.toHaveBeenCalled();
    expect(certRepo.updateRequestNotes).not.toHaveBeenCalled();
    expect(certRepo.updateCertificateFilePath).not.toHaveBeenCalled();
  });
});
