import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { grantLeaderRoleOnLink } from '../LeaderRoleOnLink';

const CLIENT = { tx: true } as never;
const ADMIN = { id: 3, roles: ['admin'], isAdmin: true };
const PASTOR = { id: 1, roles: ['pastor'], isAdmin: false };
const SECRETARY = { id: 2, roles: ['secretary'], isAdmin: false };

function setup(opts: { leads?: boolean; holders?: boolean; assigned?: boolean; temporary?: boolean } = {}) {
  const deps = {
    types: { findByMemberId: vi.fn(async () => ({ name: 'Pastor', leads_church: opts.leads ?? true })) },
    accounts: { roleHolderExists: vi.fn(async () => opts.holders ?? true), leadingServantExists: vi.fn(async () => true), hasTemporaryPassword: vi.fn(async () => opts.temporary ?? false), markLeaderRolePending: vi.fn(async () => undefined) },
    users: { assignRole: vi.fn(async () => opts.assigned ?? true) },
    roles: { findByKey: vi.fn(async () => ({ id: 20, key: 'pastor', displayName: 'Pastor', isSystem: true })) },
    audit: { insert: vi.fn(async () => undefined) },
  };
  return deps;
}

describe('grantLeaderRoleOnLink', () => {
  it('grants nothing while the account has a temporary password, and leaves it pending only for an authorised actor', async () => {
    const deps = setup({ temporary: true });
    expect(await grantLeaderRoleOnLink(CLIENT, PASTOR, 50, 10, deps as never)).toBe(false);
    expect(deps.users.assignRole).not.toHaveBeenCalled();
    expect(deps.accounts.markLeaderRolePending).toHaveBeenCalledWith(50, CLIENT);
    const other = setup({ temporary: true });
    expect(await grantLeaderRoleOnLink(CLIENT, SECRETARY, 50, 10, other as never)).toBe(false);
    expect(other.accounts.markLeaderRolePending).not.toHaveBeenCalled();
  });

  it('grants the Pastor role and logs it when the actor may manage leaders', async () => {
    const deps = setup();
    expect(await grantLeaderRoleOnLink(CLIENT, PASTOR, 50, 10, deps as never)).toBe(true);
    expect(deps.users.assignRole).toHaveBeenCalledWith(CLIENT, 50, 20, PASTOR.id);
    expect(deps.audit.insert).toHaveBeenCalledWith(CLIENT, expect.objectContaining({
      actorUserId: PASTOR.id, action: 'role_assigned', targetUserId: 50,
      details: expect.objectContaining({ reason: 'church_position' }),
    }));
  });

  it('grants nothing when the actor may not manage leaders', async () => {
    const deps = setup({ holders: true });
    expect(await grantLeaderRoleOnLink(CLIENT, SECRETARY, 50, 10, deps as never)).toBe(false);
    expect(await grantLeaderRoleOnLink(CLIENT, ADMIN, 50, 10, deps as never)).toBe(false);
    expect(deps.users.assignRole).not.toHaveBeenCalled();
    expect(deps.audit.insert).not.toHaveBeenCalled();
  });

  it('lets the administrator of a fresh install grant it, to someone else or to themselves', async () => {
    const deps = setup({ holders: false });
    expect(await grantLeaderRoleOnLink(CLIENT, ADMIN, 50, 10, deps as never)).toBe(true);
    expect(await grantLeaderRoleOnLink(CLIENT, ADMIN, ADMIN.id, 10, deps as never)).toBe(true);
  });

  it('never lets a Pastor role holder link themselves into the role', async () => {
    const deps = setup();
    expect(await grantLeaderRoleOnLink(CLIENT, PASTOR, PASTOR.id, 10, deps as never)).toBe(false);
    expect(deps.users.assignRole).not.toHaveBeenCalled();
  });

  it('grants nothing for a member without a leading position', async () => {
    const deps = setup({ leads: false, holders: false });
    expect(await grantLeaderRoleOnLink(CLIENT, ADMIN, 50, 10, deps as never)).toBe(false);
    expect(deps.users.assignRole).not.toHaveBeenCalled();
  });

  it('does not log when the account already had the role', async () => {
    const deps = setup({ assigned: false });
    expect(await grantLeaderRoleOnLink(CLIENT, PASTOR, 50, 10, deps as never)).toBe(false);
    expect(deps.audit.insert).not.toHaveBeenCalled();
  });
});
