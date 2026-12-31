vi.mock('../approvalNotifier', () => ({ notifyApplicant: vi.fn() }));
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { regRepo, memberRepo, registryRepo, client, generateFromTemplate, setAuditActor, withAuditActor, inTransaction } = vi.hoisted(() => ({
  regRepo: { findById: vi.fn(), approve: vi.fn(), reject: vi.fn() },
  memberRepo: { create: vi.fn() },
  registryRepo: { allocate: vi.fn() },
  client: { query: vi.fn() },
  generateFromTemplate: vi.fn(),
  setAuditActor: vi.fn(),
  withAuditActor: vi.fn(),
  inTransaction: vi.fn(),
}));

vi.mock('../../repositories/RegistrationRepository', () => ({
  RegistrationRepository: class { constructor() { return regRepo; } },
}));
vi.mock('../../repositories/MemberRepository', () => ({
  MemberRepository: class { constructor() { return memberRepo; } },
}));
vi.mock('../../repositories/RegistryRepository', () => ({
  RegistryRepository: class { constructor() { return registryRepo; } },
}));
vi.mock('../../access/transaction', () => ({ inTransaction }));
vi.mock('../../audit/actor', () => ({ setAuditActor, withAuditActor }));
vi.mock('../EmailService', () => ({ EmailService: class {} }));
vi.mock('../DocumentSignatoriesService', () => ({
  DocumentSignatoriesService: class { getSignatoryNames = vi.fn().mockResolvedValue({}); },
}));
vi.mock('../SettingsService', () => ({
  SettingsService: class { getDocumentChurch = vi.fn().mockResolvedValue({ churchName: 'Biserica Exemplu', churchAddress: '', churchLogo: '' }); },
}));
vi.mock('../../utils/pdfGenerator', () => ({ pdfGenerator: { generateFromTemplate } }));
vi.mock('fs/promises', () => ({ default: { mkdir: vi.fn().mockResolvedValue(undefined) } }));

import { RegistrationService } from '../RegistrationService';
import { ConflictError } from '../../utils/errors';

const pending = {
  id: 8, first_name: 'Ion', last_name: 'Pop', birth_date: '1990-01-01', gender: 'M',
  status: 'pending', children: [],
};

describe('RegistrationService with the document registry', () => {
  const service = new RegistrationService();

  beforeEach(() => {
    vi.clearAllMocks();
    inTransaction.mockImplementation((work: (c: unknown) => unknown) => work(client));
    regRepo.findById.mockResolvedValue(pending);
    memberRepo.create.mockResolvedValue({ id: 3 });
    regRepo.approve.mockResolvedValue({ ...pending, status: 'approved' });
    regRepo.reject.mockResolvedValue({ ...pending, status: 'rejected' });
    registryRepo.allocate.mockResolvedValue({ id: 1, number: 12, registeredOn: '2026-10-23' });
    generateFromTemplate.mockResolvedValue(undefined);
  });

  it('approve registers an incoming number in the same transaction', async () => {
    await service.approveRegistration(8, 7);

    expect(memberRepo.create).toHaveBeenCalledWith(expect.anything(), 7, client);
    expect(regRepo.approve).toHaveBeenCalledWith(8, 7, 3, client);
    expect(registryRepo.allocate).toHaveBeenCalledWith(client, {
      direction: 'in', category: 'registration_request', subject: 'Cerere de înscriere · Ion Pop',
      sourceType: 'registration_request', sourceId: 8, createdBy: 7,
    });
  });

  it('reject registers an incoming number', async () => {
    await service.rejectRegistration(8, 7, 'Nu');

    expect(regRepo.reject).toHaveBeenCalledWith(8, 7, 'Nu', client);
    expect(registryRepo.allocate).toHaveBeenCalledWith(client, expect.objectContaining({
      direction: 'in', sourceType: 'registration_request', sourceId: 8,
    }));
    expect(setAuditActor).toHaveBeenCalledWith(client, { userId: 7, source: 'registration' });
  });

  it('allocates nothing when the request is no longer pending', async () => {
    regRepo.reject.mockResolvedValue(null);

    await expect(service.rejectRegistration(8, 7, 'Nu')).rejects.toThrow('Cererea nu mai este în așteptare');
    expect(registryRepo.allocate).not.toHaveBeenCalled();
  });

  it('registration PDF data carries "Nr. 12 / 23.10.2026"', async () => {
    await service.approveRegistration(8, 7);

    expect(generateFromTemplate.mock.calls[0][1].registryNumber).toBe('Nr. 12 / 23.10.2026');
  });

  it('keeps the number when the PDF fails', async () => {
    generateFromTemplate.mockRejectedValue(new Error('pdf'));

    await expect(service.approveRegistration(8, 7)).rejects.toThrow('pdf');
    expect(registryRepo.allocate).toHaveBeenCalledTimes(1);
  });

  describe('approve is one transaction with the member', () => {
    const expectSingleTransaction = () => {
      expect(inTransaction).toHaveBeenCalledTimes(1);
      expect(withAuditActor).not.toHaveBeenCalled();
      expect(setAuditActor).toHaveBeenCalledWith(client, { userId: 7, source: 'registration' });
      expect(memberRepo.create).toHaveBeenCalledWith(expect.anything(), 7, client);
      expect(regRepo.approve).toHaveBeenCalledWith(8, 7, 3, client);
    };

    it('fails when the request is no longer pending, all on the transaction client', async () => {
      regRepo.approve.mockResolvedValue(null);

      await expect(service.approveRegistration(8, 7)).rejects.toThrow('Cererea nu mai este în așteptare');
      expectSingleTransaction();
      expect(registryRepo.allocate).not.toHaveBeenCalled();
      expect(generateFromTemplate).not.toHaveBeenCalled();
    });

    it('fails when the year is closed, all on the transaction client', async () => {
      registryRepo.allocate.mockRejectedValue(new ConflictError('Anul 2026 este închis.'));

      await expect(service.approveRegistration(8, 7)).rejects.toThrow('Anul 2026 este închis.');
      expectSingleTransaction();
      expect(registryRepo.allocate).toHaveBeenCalledWith(client, expect.anything());
      expect(generateFromTemplate).not.toHaveBeenCalled();
    });
  });
});
