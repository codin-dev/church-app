import { beforeEach, describe, expect, it, vi } from 'vitest';

const { certRepo, reissueRepo, registryRepo, cancelSystem, client, generateFromTemplate, unlink, poolQuery } = vi.hoisted(() => ({
  certRepo: { findCertificateById: vi.fn(), findRequestById: vi.fn() },
  reissueRepo: { reissue: vi.fn() },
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
vi.mock('../../repositories/CertificateReissueRepository', () => ({
  CertificateReissueRepository: class { constructor() { return reissueRepo; } },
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
vi.mock('../MemberService', () => ({ MemberService: class {} }));
vi.mock('../SettingsService', () => ({
  SettingsService: class { getSettings = vi.fn().mockResolvedValue({ church_name: 'Biserica', church_address: 'Adresa' }); },
}));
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

import { CertificateReissueService } from '../CertificateReissueService';
import type { AppError } from '../../utils/errors';

const issuedRequest = { id: 42, member_id: 5, member_full_name: 'Ion Pop', certificate_type: 'membership', status: 'issued', notes: null };
const certificate = { id: 9, request_id: 42, certificate_number: '148', file_path: '/old.pdf', issued_at: new Date() };
const entry = (over: Record<string, unknown> = {}) => ({
  id: 101, number: 148, registeredOn: '2026-10-22', cancelledAt: null,
  subject: 'Adeverință confirmare membru · Ion Pop', ...over,
});
// The cancelled row's subject was edited by hand; the new row's subject is built afresh, as approve builds it.
const CANCELLED_OUT = entry({ id: 101, number: 148, cancelledAt: '2026-10-23T08:00:00Z', subject: 'Adeverință · text corectat' });
const LIVE_IN = entry({ id: 100, number: 147, subject: 'Cerere adeverință · Ion Pop' });

function registryHas(rows: { certificate?: unknown; certificate_request?: unknown }) {
  registryRepo.findBySource.mockImplementation(async (sourceType: string) =>
    (rows as Record<string, unknown>)[sourceType] ?? null);
}

describe('CertificateReissueService', () => {
  const service = new CertificateReissueService();

  beforeEach(() => {
    vi.clearAllMocks();
    poolQuery.mockResolvedValue({ rows: [] });
    unlink.mockResolvedValue(undefined);
    generateFromTemplate.mockResolvedValue(undefined);
    certRepo.findCertificateById.mockResolvedValue(certificate);
    certRepo.findRequestById.mockResolvedValue(issuedRequest);
    registryHas({ certificate: CANCELLED_OUT, certificate_request: LIVE_IN });
    registryRepo.allocate.mockResolvedValue(entry({ id: 150, number: 163, registeredOn: '2026-10-24' }));
    reissueRepo.reissue.mockResolvedValue({ outcome: 'reissued', certificate: { ...certificate, certificate_number: '163' } });
  });

  it('refuses a certificate whose number is still live', async () => {
    registryHas({ certificate: entry(), certificate_request: LIVE_IN });

    await expect(service.reissueCertificate(9, 7))
      .rejects.toThrow('Adeverința are deja un număr valid. Folosește «Regenerează».');

    expect(registryRepo.allocate).not.toHaveBeenCalled();
    expect(generateFromTemplate).not.toHaveBeenCalled();
  });

  it('refuses a certificate without any registry row', async () => {
    registryHas({});

    await expect(service.reissueCertificate(9, 7))
      .rejects.toThrow('Adeverința nu are număr în registru; nu poate fi emisă din nou.');
    expect(registryRepo.allocate).not.toHaveBeenCalled();
    expect(generateFromTemplate).not.toHaveBeenCalled();
  });

  it('refuses an unknown certificate', async () => {
    certRepo.findCertificateById.mockResolvedValue(null);

    await expect(service.reissueCertificate(9, 7)).rejects.toThrow('Adeverința nu a fost găsită');
  });

  it("allocates a new outgoing number linked to the request's incoming row, with the subject approve builds", async () => {
    await service.reissueCertificate(9, 7);

    expect(registryRepo.findBySource).toHaveBeenCalledWith('certificate', 9);
    expect(registryRepo.findBySource).toHaveBeenCalledWith('certificate_request', 42);
    expect(registryRepo.allocate).toHaveBeenCalledOnce();
    expect(registryRepo.allocate).toHaveBeenCalledWith(client, {
      direction: 'out', category: 'certificate', subject: 'Adeverință confirmare membru · Ion Pop',
      sourceType: 'certificate', linkedEntryId: 100, createdBy: 7,
    });
    const actorCalls = client.query.mock.calls.filter(([sql]) => String(sql).includes("set_config('app.actor_user_id'"));
    expect(actorCalls).toHaveLength(2);
    for (const [, params] of actorCalls) expect(params).toEqual(['7', 'certificate']);
    expect(client.query.mock.invocationCallOrder[0]).toBeLessThan(registryRepo.allocate.mock.invocationCallOrder[0]);
  });

  it("builds the subject from the request's type label and member name", async () => {
    certRepo.findRequestById.mockResolvedValue({ ...issuedRequest, certificate_type: 'transfer', member_full_name: 'Ana Pop' });

    await service.reissueCertificate(9, 7);

    expect(registryRepo.allocate.mock.calls[0][1].subject).toBe('Adeverință transfer la altă biserică · Ana Pop');
  });

  it('leaves the new number unlinked when the request has no live incoming number', async () => {
    registryHas({ certificate: CANCELLED_OUT, certificate_request: entry({ id: 100, cancelledAt: '2026-10-23T08:00:00Z' }) });

    await service.reissueCertificate(9, 7);

    expect(registryRepo.allocate.mock.calls[0][1].linkedEntryId).toBeUndefined();
  });

  it('prints the new number and its registry date, then points the new row at the certificate', async () => {
    const result = await service.reissueCertificate(9, 7);

    const pdfData = generateFromTemplate.mock.calls[0][1];
    expect(pdfData.certificateNumber).toBe('163');
    expect(pdfData.certificateDate).toBe('24.10.2026');
    expect(reissueRepo.reissue).toHaveBeenCalledWith(client, {
      certificateId: 9, certificateNumber: '163',
      filePath: expect.stringMatching(/^\/uploads\/certificates\/certificate_membership_5_\d+\.pdf$/),
      registryEntryId: 150,
    });
    expect(result.certificate.certificate_number).toBe('163');
    expect(cancelSystem).not.toHaveBeenCalled();
  });

  it('cancels only the new number when the PDF fails; the old row stays cancelled', async () => {
    generateFromTemplate.mockRejectedValue(new Error('chromium crashed'));

    await expect(service.reissueCertificate(9, 7)).rejects.toThrow('chromium crashed');

    expect(cancelSystem).toHaveBeenCalledOnce();
    expect(cancelSystem).toHaveBeenCalledWith(client, [150], 'Eroare la generare');
    expect(reissueRepo.reissue).not.toHaveBeenCalled();
  });

  it('cancels the new number and deletes the PDF when saving fails', async () => {
    reissueRepo.reissue.mockRejectedValue(new Error('update failed'));

    await expect(service.reissueCertificate(9, 7)).rejects.toThrow('update failed');

    expect(cancelSystem).toHaveBeenCalledWith(client, [150], 'Eroare la generare');
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining('certificate_membership_5_'));
  });

  it('answers 409 and cancels the new number as already re-issued when another re-issue won', async () => {
    reissueRepo.reissue.mockResolvedValue({ outcome: 'already_reissued' });

    const error = await service.reissueCertificate(9, 7).catch((e: unknown) => e);

    expect((error as AppError).statusCode).toBe(409);
    expect((error as Error).message).toBe('Adeverința a fost deja emisă din nou');

    expect(cancelSystem).toHaveBeenCalledWith(client, [150], 'Adeverința fusese deja emisă din nou');
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining('certificate_membership_5_'));
  });

  it('answers 404 and cancels the new number as deleted when the certificate was deleted meanwhile', async () => {
    reissueRepo.reissue.mockResolvedValue({ outcome: 'missing' });

    const error = await service.reissueCertificate(9, 7).catch((e: unknown) => e);

    expect((error as AppError).statusCode).toBe(404);
    expect((error as Error).message).toBe('Adeverința nu a fost găsită');
    expect(cancelSystem).toHaveBeenCalledWith(client, [150], 'Adeverința a fost ștearsă');
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining('certificate_membership_5_'));
  });

  it('lets a closed-year error through without cancelling anything', async () => {
    registryRepo.allocate.mockRejectedValue(new Error('Anul 2026 este închis.'));

    await expect(service.reissueCertificate(9, 7)).rejects.toThrow('Anul 2026 este închis.');

    expect(cancelSystem).not.toHaveBeenCalled();
    expect(generateFromTemplate).not.toHaveBeenCalled();
  });
});
