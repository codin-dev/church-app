vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: async () => ({ query: vi.fn(), release: vi.fn() }) } }));
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { regRepo, identity, generate } = vi.hoisted(() => ({
  regRepo: { create: vi.fn(), findById: vi.fn() },
  generate: vi.fn(),
  identity: { commitments: [] as string[] },
}));

vi.mock('../../repositories/RegistrationRepository', () => ({ RegistrationRepository: class { constructor() { return regRepo; } } }));
vi.mock('../../repositories/MemberRepository', () => ({ MemberRepository: class {} }));
vi.mock('../../repositories/RegistryRepository', () => ({ RegistryRepository: class { findBySource = vi.fn().mockResolvedValue(null); } }));
vi.mock('../approvalNotifier', () => ({ notifyApprovers: vi.fn(), notifyApplicant: vi.fn() }));
vi.mock('../DocumentSignatoriesService', () => ({ DocumentSignatoriesService: class { getSignatoryNames = vi.fn().mockResolvedValue({ pastorName: '', secretaryName: '', leaderTitle: 'Pastor' }); } }));
vi.mock('../../utils/pdfGenerator', () => ({ pdfGenerator: { generateFromTemplate: generate } }));
vi.mock('fs/promises', () => ({ default: { mkdtemp: vi.fn().mockResolvedValue('/tmp/x'), mkdir: vi.fn() } }));
vi.mock('../SettingsService', () => ({
  SettingsService: class {
    getChurchIdentity = vi.fn(async () => identity);
    getDocumentChurch = vi.fn(async () => ({ churchName: 'B', commitments: identity.commitments, leaderTitle: 'Pastor' }));
  },
}));

import { RegistrationService } from '../RegistrationService';

const input = (over: Record<string, unknown> = {}): Parameters<RegistrationService['createRegistration']>[0] => ({
  first_name: 'Ion', last_name: 'Pop', birth_date: '1990-01-01', gender: 'M' as const, marital_status: 'S' as const,
  phone_number: '', commitments_accepted: false, commitments_shown: identity.commitments, consent_accepted: true, ...over,
} as never);

describe('RegistrationService commitments', () => {
  const service = new RegistrationService();

  beforeEach(() => {
    vi.clearAllMocks();
    regRepo.create.mockImplementation(async (data: Record<string, unknown>) => ({ id: 1, ...data }));
  });

  it('asks the commitment when the church lists some', async () => {
    identity.commitments = ['Regulile bisericii'];
    await expect(service.createRegistration(input())).rejects.toThrow('angajamentul');
    expect(regRepo.create).not.toHaveBeenCalled();
    await service.createRegistration(input({ commitments_accepted: true }));
    expect(regRepo.create.mock.calls[0][0].commitments_accepted_at).toBeInstanceOf(Date);
  });

  it('refuses a form that showed another list than the current one, and stores nothing', async () => {
    identity.commitments = ['Unu', 'Doi'];
    await expect(service.createRegistration(input({ commitments_accepted: true, commitments_shown: ['Unu'] })))
      .rejects.toThrow('Reîncărcați pagina, recitiți-le');
    await expect(service.createRegistration(input({ commitments_accepted: true, commitments_shown: ['Doi', 'Unu'] })))
      .rejects.toThrow('recitiți');
    // A form that lost the identity shows nothing and sends nothing
    await expect(service.createRegistration(input({ commitments_accepted: true, commitments_shown: undefined })))
      .rejects.toThrow('recitiți');
    expect(regRepo.create).not.toHaveBeenCalled();
  });

  it('refuses a form that showed a list when the church has since emptied it', async () => {
    identity.commitments = [];
    await expect(service.createRegistration(input({ commitments_shown: ['Vechi'] }))).rejects.toThrow('recitiți');
    expect(regRepo.create).not.toHaveBeenCalled();
  });

  it('does not ask it, and records none, when the list is empty', async () => {
    identity.commitments = [];
    await service.createRegistration(input());
    expect(regRepo.create.mock.calls[0][0].commitments_accepted_at).toBeNull();
    expect(regRepo.create.mock.calls[0][0].consent_accepted_at).toBeInstanceOf(Date);
  });

  it('still asks the consent', async () => {
    identity.commitments = [];
    await expect(service.createRegistration(input({ consent_accepted: false }))).rejects.toThrow('acordul');
  });

  it('stores the list that was shown with the request', async () => {
    identity.commitments = ['Unu', 'Doi'];
    await service.createRegistration(input({ commitments_accepted: true }));
    expect(regRepo.create.mock.calls[0][0].commitments_text).toEqual(['Unu', 'Doi']);
    identity.commitments = [];
    await service.createRegistration(input());
    expect(regRepo.create.mock.calls[1][0].commitments_text).toBeNull();
  });

  it('prints the snapshot of the request, not the settings of today', async () => {
    const request = { id: 8, first_name: 'Ion', last_name: 'Pop', children: [], commitments_accepted_at: new Date(), commitments_text: ['Cele vechi'] };
    regRepo.findById.mockResolvedValue(request);
    identity.commitments = ['Cele noi'];
    await service.generateRequestPdf(8);
    expect(generate.mock.calls[0][1].commitments).toEqual(['Cele vechi']);

    identity.commitments = [];
    await service.generateRequestPdf(8);
    expect(generate.mock.calls[1][1].commitments).toEqual(['Cele vechi']);

    // No snapshot: the block does not print, the form is still produced
    regRepo.findById.mockResolvedValue({ ...request, commitments_text: null });
    identity.commitments = ['Cele noi'];
    await service.generateRequestPdf(8);
    expect(generate.mock.calls[2][1].commitments).toEqual([]);
  });
});
