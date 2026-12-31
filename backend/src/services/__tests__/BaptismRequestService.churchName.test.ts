import { beforeEach, describe, expect, it, vi } from 'vitest';

const { generateFromTemplate, getSetting } = vi.hoisted(() => ({
  generateFromTemplate: vi.fn().mockResolvedValue(undefined),
  getSetting: vi.fn(),
}));

vi.mock('../../repositories/BaptismRequestRepository', () => ({ BaptismRequestRepository: class {} }));
vi.mock('../../repositories/RegistryRepository', () => ({ RegistryRepository: class {} }));
vi.mock('../SettingsService', () => ({ SettingsService: class { getSetting = getSetting; } }));
vi.mock('../EmailService', () => ({ EmailService: class {} }));
vi.mock('../approvalNotifier', () => ({ notifyApplicant: vi.fn(), certificateApplicant: vi.fn(), notifyApprovers: vi.fn() }));
vi.mock('../../utils/pdfGenerator', () => ({ pdfGenerator: { generateFromTemplate } }));
vi.mock('fs/promises', () => ({ default: { mkdir: vi.fn().mockResolvedValue(undefined) } }));

import { BaptismRequestService } from '../BaptismRequestService';

const request = { id: 7, first_name: 'Ana', last_name: 'Ene', created_at: new Date() };
const generate = (service: BaptismRequestService) =>
  (service as unknown as { generateBaptismRequestPDF(r: unknown): Promise<string> }).generateBaptismRequestPDF(request);

describe('BaptismRequestService document church name', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not invent a denomination when the name is missing from settings', async () => {
    getSetting.mockResolvedValue(null);
    await generate(new BaptismRequestService());
    expect(generateFromTemplate.mock.calls[0][1].churchName).toBe('');
  });

  it('prints the configured church name', async () => {
    getSetting.mockResolvedValue('Biserica Exemplu');
    await generate(new BaptismRequestService());
    expect(generateFromTemplate.mock.calls[0][1].churchName).toBe('Biserica Exemplu');
  });
});
