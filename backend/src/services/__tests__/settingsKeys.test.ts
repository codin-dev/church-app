import { beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, clientQuery } = vi.hoisted(() => {
  process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'ab'.repeat(32);
  return { poolQuery: vi.fn(), clientQuery: vi.fn() };
});
vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect: vi.fn(async () => ({ query: clientQuery, release: vi.fn() })) },
}));

import { SettingsService } from '../SettingsService';

const rows = (values: Record<string, string>) => ({
  rows: Object.entries(values).map(([setting_key, setting_value]) => ({ setting_key, setting_value })),
});

const writes = () => clientQuery.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO church_settings'));

describe('SettingsService.updateSettings validation', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    clientQuery.mockResolvedValue({ rows: [] });
    poolQuery.mockResolvedValue({ rows: [] });
    await (new SettingsService() as unknown as { settingsCache: { invalidateAll(): Promise<void> } })
      .settingsCache.invalidateAll();
  });

  it('rejects unknown keys', async () => {
    await expect(new SettingsService().updateSettings({ nope: 'x' }, 1)).rejects.toMatchObject({ statusCode: 400 });
    expect(clientQuery).not.toHaveBeenCalled();
  });

  it('rejects the songs "new" window, which left with the songs module', async () => {
    await expect(new SettingsService().updateSettings({ new_record_days_songs: '7' }, 1)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects the whole update when one key is unknown', async () => {
    await expect(new SettingsService().updateSettings({ church_name: 'A', nope: 'x' }, 1)).rejects.toMatchObject({ statusCode: 400 });
    expect(writes()).toHaveLength(0);
  });

  it('rejects keys with dedicated endpoints', async () => {
    for (const key of ['senior_pastor_member_id', 'secretary_member_id', 'church_logo_version', 'church_logo']) {
      await expect(new SettingsService().updateSettings({ [key]: '1' }, 1)).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(clientQuery).not.toHaveBeenCalled();
  });

  it('still lets the server write its own keys', async () => {
    await new SettingsService().writeSettings({ senior_pastor_member_id: '4' }, 1);
    expect(writes()).toHaveLength(1);
  });

  it('accepts every key the settings pages send', async () => {
    const keys = [
      'church_name', 'church_short_name', 'church_address', 'church_email', 'church_phone',
      'new_record_days_members', 'new_record_days_inventory',
      'ai_provider', 'ai_model', 'ai_api_key', 'max_document_size',
      'webauthn_enabled', 'webauthn_platform_authenticators', 'webauthn_hybrid_authenticators',
      'webauthn_conditional_ui', 'webauthn_first_login_prompt', 'webauthn_require_user_verification',
    ];
    await new SettingsService().updateSettings(Object.fromEntries(keys.map(key => [key, 'x'])), 1);
    expect(writes()).toHaveLength(keys.length);
  });

  it('rejects an invalid or unsafe color', async () => {
    for (const color of ['red', '#12', '#000;}body{', 'url(x)']) {
      await expect(new SettingsService().updateSettings({ church_accent_color: color }, 1)).rejects.toMatchObject({ statusCode: 400 });
      await expect(new SettingsService().updateSettings({ church_primary_color: color }, 1)).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(clientQuery).not.toHaveBeenCalled();
  });

  it('rejects a low contrast primary color', async () => {
    await expect(new SettingsService().updateSettings({ church_primary_color: '#ffff00' }, 1))
      .rejects.toThrow(/prea deschisă/);
    await new SettingsService().updateSettings({ church_primary_color: '#334155' }, 1);
    expect(writes()).toHaveLength(1);
  });

  it('rejects malformed lists and non-string values', async () => {
    const service = new SettingsService();
    await expect(service.updateSettings({ membership_commitments: '{"a":1}' }, 1)).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.updateSettings({ disabled_modules: 'nope' }, 1)).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.updateSettings({ church_name: 5 as unknown as string }, 1)).rejects.toMatchObject({ statusCode: 400 });
    await service.updateSettings({ membership_commitments: '["a","b"]', disabled_modules: '[]' }, 1);
    expect(writes()).toHaveLength(2);
  });
});

describe('leader titles in settings', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('requires both titles or neither', async () => {
    const service = new SettingsService();
    await expect(service.updateSettings({ term_leader: 'Preot' }, 1)).rejects.toThrow(/ambele denumiri/);
    await expect(service.updateSettings({ term_leader: 'Preot', term_leader_plural: '  ' }, 1)).rejects.toThrow(/ambele denumiri/);
    await expect(service.updateSettings({ term_leader: '', term_leader_plural: 'Preoți' }, 1)).rejects.toThrow(/ambele denumiri/);
    expect(writes()).toHaveLength(0);
    await service.updateSettings({ term_leader: 'Preot', term_leader_plural: 'Preoți' }, 1);
    await service.updateSettings({ term_leader: '', term_leader_plural: '' }, 1);
  });

  it('stores the titles without the spaces around them', async () => {
    await new SettingsService().updateSettings({ term_leader: '  Preot ', term_leader_plural: ' Preoți  ' }, 1);
    const stored = writes().flatMap(call => call[1] as unknown[]);
    expect(stored).toContain('Preot');
    expect(stored).toContain('Preoți');
    expect(stored).not.toContain('  Preot ');
  });

  it('reads a half-set pair as the default for both', async () => {
    poolQuery.mockResolvedValue(rows({ term_leader: 'Preot', term_leader_plural: ' ' }));
    await (new SettingsService() as unknown as { settingsCache: { invalidateAll(): Promise<void> } }).settingsCache.invalidateAll();
    const identity = await new SettingsService().getChurchIdentity();
    expect([identity.leaderTitle, identity.leaderTitlePlural]).toEqual(['Pastor', 'Pastori']);
  });
});

describe('SettingsService.getChurchIdentity', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await (new SettingsService() as unknown as { settingsCache: { invalidateAll(): Promise<void> } })
      .settingsCache.invalidateAll();
  });

  it('has defaults on a fresh install', async () => {
    poolQuery.mockResolvedValue({ rows: [] });
    expect(await new SettingsService().getChurchIdentity()).toEqual({
      name: '', shortName: '', address: '', locality: '', primaryColor: '#334155', accentColor: '#b45309',
      logoUrl: '', leaderTitle: 'Pastor', leaderTitlePlural: 'Pastori', commitments: [], disabledModules: [],
    });
  });

  it('parses commitments, tolerating invalid JSON as an empty list', async () => {
    poolQuery.mockResolvedValue(rows({ membership_commitments: '["Unu","Doi"]', disabled_modules: '["songs"]' }));
    const identity = await new SettingsService().getChurchIdentity();
    expect(identity.commitments).toEqual(['Unu', 'Doi']);
    expect(identity.disabledModules).toEqual(['songs']);

    await (new SettingsService() as unknown as { settingsCache: { invalidateAll(): Promise<void> } })
      .settingsCache.invalidateAll();
    poolQuery.mockResolvedValue(rows({ membership_commitments: '{broken', disabled_modules: '"x"' }));
    const broken = await new SettingsService().getChurchIdentity();
    expect(broken.commitments).toEqual([]);
    expect(broken.disabledModules).toEqual([]);
  });

  it('builds a versioned logo url and ignores a stored color that is not plain hex', async () => {
    poolQuery.mockResolvedValue(rows({ church_logo_version: '99', church_primary_color: '#000;}body{' }));
    const identity = await new SettingsService().getChurchIdentity();
    expect(identity.logoUrl).toContain('?v=99');
    expect(identity.primaryColor).toBe('#334155');
  });

  it('changes the logo and icon version when only the primary color changes', async () => {
    const versionFor = async (color: string) => {
      await (new SettingsService() as unknown as { settingsCache: { invalidateAll(): Promise<void> } })
        .settingsCache.invalidateAll();
      poolQuery.mockResolvedValue(rows({ church_logo_version: '99', church_primary_color: color }));
      return new URL((await new SettingsService().getChurchIdentity()).logoUrl, 'http://x.invalid').searchParams.get('v');
    };
    const red = await versionFor('#aa0000');
    const blue = await versionFor('#0000aa');
    expect(red).toBe('99-aa0000');
    expect(blue).not.toBe(red);
    expect(await versionFor('#aa0000')).toBe(red);
  });

  it('trims commitments and drops blank ones, so the list matches what the forms show', async () => {
    poolQuery.mockResolvedValue(rows({ membership_commitments: '["  Unu ","","   ","Doi"]' }));
    expect((await new SettingsService().getChurchIdentity()).commitments).toEqual(['Unu', 'Doi']);
  });
});
