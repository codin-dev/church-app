import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { SONGS_PERMISSIONS, createFindOidcAccount, type AccountDeps } from '../accounts';

const active = { isActive: true, sessionsRevokedAt: null };

function deps(over: Partial<AccountDeps> = {}): AccountDeps {
  return {
    getAccessState: async () => active,
    getUserRolesAndPermissions: async () => ({ roles: ['member'], permissions: [] }),
    getMemberName: async () => 'Ana Exemplu',
    ...over,
  };
}

describe('SONGS_PERMISSIONS', () => {
  it('lists the songs zone permissions', () => {
    expect([...SONGS_PERMISSIONS]).toEqual(['view_songs', 'manage_songs', 'manage_song_categories']);
  });
});

describe('findOidcAccount', () => {
  it('returns undefined for a missing or deactivated user', async () => {
    expect(await createFindOidcAccount(deps({ getAccessState: async () => null }))('5')).toBeUndefined();
    expect(
      await createFindOidcAccount(deps({ getAccessState: async () => ({ isActive: false, sessionsRevokedAt: null }) }))('5')
    ).toBeUndefined();
  });

  it('returns undefined for a sub that is not digits only', async () => {
    const find = createFindOidcAccount(deps());
    for (const sub of ['', 'abc', '5x', '-1', '1.5', ' 5', '0x10']) expect(await find(sub)).toBeUndefined();
  });

  it('returns undefined when sessions were revoked after the token was issued', async () => {
    const issued = 1_700_000_000;
    const find = createFindOidcAccount(
      deps({ getAccessState: async () => ({ isActive: true, sessionsRevokedAt: new Date((issued + 10) * 1000) }) })
    );
    expect(await find('5', issued)).toBeUndefined();
    expect(await find('5', issued + 20)).toBeDefined();
  });

  it('keeps only songs permissions in the songs claim', async () => {
    const find = createFindOidcAccount(
      deps({
        getUserRolesAndPermissions: async () => ({
          roles: ['x'],
          permissions: ['manage_members', 'view_songs', 'manage_songs'],
        }),
      })
    );
    const claims = await (await find('5'))!.claims();
    expect(claims.songs).toEqual(['view_songs', 'manage_songs']);
  });

  it('gives an admin every songs permission, like authorize()', async () => {
    const find = createFindOidcAccount(
      deps({ getUserRolesAndPermissions: async () => ({ roles: ['admin'], permissions: [] }) })
    );
    expect((await (await find('5'))!.claims()).songs).toEqual([...SONGS_PERMISSIONS]);
  });

  it('logs in a user without songs permissions with songs: []', async () => {
    const account = await createFindOidcAccount(deps())('5');
    expect(account!.accountId).toBe('5');
    expect((await account!.claims()).songs).toEqual([]);
  });

  it('uses the member full name, else "Utilizator <id>"', async () => {
    expect((await (await createFindOidcAccount(deps())('5'))!.claims()).name).toBe('Ana Exemplu');
    const none = createFindOidcAccount(deps({ getMemberName: async () => null }));
    expect(await (await none('7'))!.claims()).toEqual({ sub: '7', name: 'Utilizator 7', songs: [] });
  });
});
