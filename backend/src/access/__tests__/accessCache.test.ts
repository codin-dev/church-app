import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({ getAccessState: vi.fn(), getUserRolesAndPermissions: vi.fn() }));
vi.mock('../../repositories/UserRepository', () => ({
  UserRepository: vi.fn(function UserRepository() { return repo; }),
}));

import { invalidateAccess, loadLiveAccess } from '../accessCache';

const claims = { userId: 9, roles: ['member'], permissions: [] };

beforeEach(() => {
  invalidateAccess();
  vi.clearAllMocks();
  repo.getUserRolesAndPermissions.mockResolvedValue({ roles: ['member'], permissions: [] });
});

describe('loadLiveAccess', () => {
  it('does not cache a read that was in flight when the user was invalidated', async () => {
    let finishRead: (state: object) => void = () => {};
    repo.getAccessState.mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
    const staleLoad = loadLiveAccess(claims);

    // The admin deactivates the account while the read above is still running.
    invalidateAccess(9);
    finishRead({ isActive: true, sessionsRevokedAt: null });
    await staleLoad;

    repo.getAccessState.mockResolvedValue({ isActive: false, sessionsRevokedAt: null });
    expect((await loadLiveAccess(claims))?.isActive).toBe(false);
  });

  it('serves a cached read until it is invalidated', async () => {
    repo.getAccessState.mockResolvedValue({ isActive: true, sessionsRevokedAt: null });
    await loadLiveAccess(claims);
    await loadLiveAccess(claims);
    expect(repo.getAccessState).toHaveBeenCalledTimes(1);
  });
});
