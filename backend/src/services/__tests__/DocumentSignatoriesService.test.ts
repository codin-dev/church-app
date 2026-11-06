import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, signs, names, writeSettings, getSettings } = vi.hoisted(() => ({
  query: vi.fn(),
  signs: vi.fn(),
  names: vi.fn(),
  writeSettings: vi.fn(async () => undefined),
  getSettings: vi.fn(async () => ({ senior_pastor_member_id: '', secretary_member_id: '' })),
}));
vi.mock('../../config/database', () => ({ pool: { query } }));
vi.mock('../../access/transaction', () => ({ inTransaction: async (work: (c: unknown) => unknown) => work({}) }));
vi.mock('../../access/seniorPastorRole', () => ({ syncSeniorPastorRole: vi.fn(async () => []) }));
vi.mock('../../access/accessCache', () => ({ invalidateAccess: vi.fn() }));
vi.mock('../SettingsService', () => ({ SettingsService: class { getSettings = getSettings; writeSettings = writeSettings; } }));
vi.mock('../../repositories/ServantTypeRepository', () => ({
  ServantTypeRepository: class { memberCanBeSenior = signs; seniorTypeNames = names; },
}));

import { DocumentSignatoriesService } from '../DocumentSignatoriesService';

const ADMIN = { id: 1, isAdmin: true };

beforeEach(() => {
  vi.clearAllMocks();
  query.mockResolvedValue({ rows: [], rowCount: 0 });
});

describe('DocumentSignatoriesService.updateSignatories', () => {
  it('renamed leader can be picked as senior: the check reads the capabilities, not a name', async () => {
    signs.mockResolvedValue(true);
    await new DocumentSignatoriesService().updateSignatories(8, null, ADMIN);
    expect(signs).toHaveBeenCalledWith(8);
    expect(writeSettings).toHaveBeenCalledWith(expect.objectContaining({ senior_pastor_member_id: '8' }), 1);
  });

  it('refuses a member whose type does not sign, naming the types that do', async () => {
    signs.mockResolvedValue(false);
    names.mockResolvedValue(['Preot', 'Episcop']);
    await expect(new DocumentSignatoriesService().updateSignatories(8, null, ADMIN))
      .rejects.toThrow('Pastorul principal trebuie ales dintre slujitorii cu poziția Preot sau Episcop');
    expect(writeSettings).not.toHaveBeenCalled();
  });

  it('says so when no type signs documents', async () => {
    signs.mockResolvedValue(false);
    names.mockResolvedValue([]);
    await expect(new DocumentSignatoriesService().updateSignatories(8, null, ADMIN))
      .rejects.toThrow('Niciun tip de slujitor nu conduce biserica și semnează documente');
  });

  it('does not check the senior again while the pick is unchanged', async () => {
    getSettings.mockResolvedValueOnce({ senior_pastor_member_id: '8', secretary_member_id: '' });
    getSettings.mockResolvedValueOnce({ senior_pastor_member_id: '8', secretary_member_id: '' });
    query.mockResolvedValue({ rows: [{ id: 8, full_name: 'X' }], rowCount: 1 });
    signs.mockResolvedValue(false);
    await new DocumentSignatoriesService().updateSignatories(8, 3, ADMIN);
    expect(signs).not.toHaveBeenCalled();
  });
});
