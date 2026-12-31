import { beforeEach, describe, expect, it, vi } from 'vitest';

const { repo, registryRepo, client } = vi.hoisted(() => ({
  repo: { findById: vi.fn(), approve: vi.fn(), reject: vi.fn(), complete: vi.fn() },
  registryRepo: { allocate: vi.fn() },
  client: { query: vi.fn() },
}));

vi.mock('../../repositories/BaptismRequestRepository', () => ({
  BaptismRequestRepository: class { constructor() { return repo; } },
}));
vi.mock('../../repositories/RegistryRepository', () => ({
  RegistryRepository: class { constructor() { return registryRepo; } },
}));
vi.mock('../../access/transaction', () => ({
  inTransaction: (work: (c: unknown) => unknown) => work(client),
}));
vi.mock('../SettingsService', () => ({
  SettingsService: class { getSetting = vi.fn().mockResolvedValue('Biserica'); },
}));
vi.mock('../EmailService', () => ({ EmailService: class {} }));
vi.mock('../approvalNotifier', () => ({ notifyApplicant: vi.fn(), certificateApplicant: vi.fn(), notifyApprovers: vi.fn() }));
vi.mock('../../utils/pdfGenerator', () => ({
  pdfGenerator: { generateFromTemplate: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('fs/promises', () => ({ default: { mkdir: vi.fn().mockResolvedValue(undefined), unlink: vi.fn() } }));

import { BaptismRequestService } from '../BaptismRequestService';

const base = { id: 5, first_name: 'Ana', last_name: 'Ene', created_at: new Date() };

describe('BaptismRequestService with the document registry', () => {
  const service = new BaptismRequestService();

  beforeEach(() => {
    vi.clearAllMocks();
    repo.findById.mockResolvedValue({ ...base, status: 'pending' });
    repo.approve.mockResolvedValue({ ...base, status: 'approved' });
    repo.reject.mockResolvedValue({ ...base, status: 'rejected' });
    repo.complete.mockResolvedValue({ ...base, status: 'completed' });
    registryRepo.allocate.mockResolvedValue({ id: 1, number: 3, registeredOn: '2026-10-23' });
  });

  it('approve registers an incoming number in the same transaction', async () => {
    await service.approveBaptismRequest(5, 7);

    expect(repo.approve).toHaveBeenCalledWith(5, expect.any(String), client);
    expect(registryRepo.allocate).toHaveBeenCalledWith(client, {
      direction: 'in', category: 'baptism_request', subject: 'Cerere de botez · Ana Ene',
      sourceType: 'baptism_request', sourceId: 5, createdBy: 7,
    });
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("set_config('app.actor_user_id'"), ['7', '']);
  });

  it('reject registers an incoming number', async () => {
    await service.rejectBaptismRequest(5, 7, 'Nu');

    expect(repo.reject).toHaveBeenCalledWith(5, 'Nu', client);
    expect(registryRepo.allocate).toHaveBeenCalledWith(client, expect.objectContaining({
      direction: 'in', sourceType: 'baptism_request', sourceId: 5, createdBy: 7,
    }));
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("set_config('app.actor_user_id'"), ['7', '']);
  });

  it('allocates nothing when the request is no longer pending', async () => {
    repo.reject.mockResolvedValue(null);

    await expect(service.rejectBaptismRequest(5, 7, 'Nu')).rejects.toThrow('Cererea nu mai este în așteptare');
    expect(registryRepo.allocate).not.toHaveBeenCalled();
  });

  it('completing a baptism request allocates nothing', async () => {
    repo.findById.mockResolvedValue({ ...base, status: 'approved' });

    await service.completeBaptismRequest(5, 7);

    expect(registryRepo.allocate).not.toHaveBeenCalled();
  });
});
