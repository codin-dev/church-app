import { beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query: poolQuery, connect: vi.fn() } }));

import { SettingsService } from '../SettingsService';

const rows = (values: Record<string, string>) => ({
  rows: Object.entries(values).map(([setting_key, setting_value]) => ({ setting_key, setting_value })),
});

describe('SettingsService.getChurchIdentity', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // The settings cache lives in a process-wide provider: start every test cold.
    await (new SettingsService() as unknown as { settingsCache: { invalidateAll(): Promise<void> } })
      .settingsCache.invalidateAll();
  });

  it('returns only identity fields', async () => {
    poolQuery.mockResolvedValue(rows({
      church_name: 'Biserica Exemplu',
      church_short_name: 'Exemplu',
      church_address: 'Strada Exemplu 1, Localitatea Exemplu',
      church_email: 'contact@exemplu.ro',
      church_phone: '0700000000',
      senior_pastor_member_id: '12',
      max_document_size: '5',
    }));
    const identity = await new SettingsService().getChurchIdentity();
    expect(identity).not.toHaveProperty('senior_pastor_member_id');
    expect(identity).not.toHaveProperty('church_email');
    expect(identity.address).toBe('Strada Exemplu 1, Localitatea Exemplu');
    expect(identity.name).toBe('Biserica Exemplu');
    expect(identity.shortName).toBe('Exemplu');
  });

  it('falls back from short name to name', async () => {
    poolQuery.mockResolvedValue(rows({ church_name: 'Biserica Exemplu' }));
    const identity = await new SettingsService().getChurchIdentity();
    expect(identity.shortName).toBe('Biserica Exemplu');
  });

  it('returns empty strings on a fresh install', async () => {
    poolQuery.mockResolvedValue({ rows: [] });
    const identity = await new SettingsService().getChurchIdentity();
    expect(identity).toMatchObject({ name: '', shortName: '', address: '', logoUrl: '' });
  });
});
