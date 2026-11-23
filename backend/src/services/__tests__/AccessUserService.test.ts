import { beforeEach, describe, expect, it, vi } from 'vitest';

const { client, connect, invalidateAccess } = vi.hoisted(() => ({
  client: { query: vi.fn(), release: vi.fn() },
  connect: vi.fn(),
  invalidateAccess: vi.fn(),
}));

vi.mock('../../config/database', () => ({ pool: { connect, query: vi.fn() } }));
vi.mock('../../access/accessCache', () => ({ invalidateAccess }));
vi.mock('../AuthService', () => ({ AuthService: class {} }));
vi.mock('../../repositories/UserRepository', () => ({ UserRepository: class {} }));

import { AccessUserService } from '../AccessUserService';

const ADMIN_ROLE = { id: 1, key: 'admin', displayName: 'Administrator', isSystem: true };
const PASTOR_ROLE = { id: 2, key: 'pastor', displayName: 'Pastor', isSystem: true };
const MEMBER_ROLE = { id: 4, key: 'member', displayName: 'Membru', isSystem: true };
const SENIOR_PASTOR_ROLE = { id: 5, key: 'senior_pastor', displayName: 'Pastor principal', isSystem: true };

function makeDeps() {
  const roleById: Record<number, typeof ADMIN_ROLE> = { 1: ADMIN_ROLE, 2: PASTOR_ROLE, 4: MEMBER_ROLE, 5: SENIOR_PASTOR_ROLE };
  return {
    users: {
      findById: vi.fn().mockResolvedValue({ id: 9, email: 'ion@example.ro', hasRealEmail: true, roles: [], isActive: true }),
      assignRole: vi.fn().mockResolvedValue(true),
      revokeRole: vi.fn().mockResolvedValue(true),
      setActive: vi.fn(),
      countActiveAdminsForUpdate: vi.fn().mockResolvedValue(2),
      createInvited: vi.fn().mockResolvedValue(30),
      linkMember: vi.fn(),
      clearLeaderRolePending: vi.fn(),
      setEmail: vi.fn(),
      memberHasAccount: vi.fn().mockResolvedValue(false),
      rolesWithPermissions: vi.fn().mockResolvedValue([]),
      list: vi.fn(),
      membersWithoutAccount: vi.fn(),
    },
    roles: {
      findById: vi.fn(async (id: number) => roleById[id] ?? null),
      findByKey: vi.fn(async (key: string) => Object.values(roleById).find(r => r.key === key) ?? null),
    },
    audit: { insert: vi.fn() },
    auth: { requestPasswordReset: vi.fn(), revokeAllUserTokens: vi.fn() },
    userRepo: { markSessionsRevoked: vi.fn(), findByEmail: vi.fn().mockResolvedValue(null), findByMemberId: vi.fn().mockResolvedValue(null) },
  };
}

let deps: ReturnType<typeof makeDeps>;
let service: AccessUserService;

beforeEach(() => {
  vi.clearAllMocks();
  connect.mockResolvedValue(client);
  deps = makeDeps();
  service = new AccessUserService(deps as never);
});

describe('last active admin', () => {
  it('refuses to revoke the admin role from the last active admin, counting on the same client', async () => {
    deps.users.countActiveAdminsForUpdate.mockResolvedValue(1);
    deps.users.findById.mockResolvedValue({ id: 9, email: 'a@b.ro', hasRealEmail: true, roles: [ADMIN_ROLE], isActive: true });
    await expect(service.revokeRole(7, 9, 1)).rejects.toMatchObject({
      statusCode: 409, message: 'Trebuie să rămână cel puțin un administrator activ.',
    });
    expect(deps.users.countActiveAdminsForUpdate).toHaveBeenCalledWith(client);
    expect(deps.users.revokeRole).not.toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
  });

  it('refuses to deactivate the last active admin', async () => {
    deps.users.countActiveAdminsForUpdate.mockResolvedValue(1);
    deps.users.findById.mockResolvedValue({ id: 9, email: 'a@b.ro', hasRealEmail: true, roles: [ADMIN_ROLE], isActive: true });
    await expect(service.deactivate(7, 9)).rejects.toMatchObject({
      statusCode: 409, message: 'Trebuie să rămână cel puțin un administrator activ.',
    });
    expect(deps.users.setActive).not.toHaveBeenCalled();
  });
});

describe('self-protection', () => {
  it('refuses to let an admin revoke their own admin role', async () => {
    await expect(service.revokeRole(7, 7, 1)).rejects.toMatchObject({
      statusCode: 400, message: 'Nu îți poți scoate singur rolul de administrator.',
    });
  });

  it('refuses to let a user deactivate their own account', async () => {
    await expect(service.deactivate(7, 7)).rejects.toMatchObject({
      statusCode: 400, message: 'Nu îți poți dezactiva propriul cont.',
    });
  });
});

describe('sendPasswordReset', () => {
  it('refuses accounts with a placeholder email', async () => {
    deps.users.findById.mockResolvedValue({ id: 9, email: '0722@temp.church.ro', hasRealEmail: false, roles: [], isActive: true });
    await expect(service.sendPasswordReset(7, 9)).rejects.toMatchObject({
      statusCode: 400, message: 'Contul nu are o adresă de email reală.',
    });
    expect(deps.auth.requestPasswordReset).not.toHaveBeenCalled();
  });
});

describe('assignRole', () => {
  it('logs role_assigned with the role name and invalidates access after commit', async () => {
    client.query.mockResolvedValue({ rows: [], rowCount: 0 }); // the senior pastor sync reads nothing
    await service.assignRole(7, 9, 2);
    expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({
      actorUserId: 7, action: 'role_assigned', targetUserId: 9, targetRoleId: 2,
      details: expect.objectContaining({ roleName: 'Pastor' }),
    }));
    const commitOrder = client.query.mock.calls.findIndex(c => c[0] === 'COMMIT');
    expect(commitOrder).toBeGreaterThan(-1);
    expect(invalidateAccess).toHaveBeenCalledWith(9);
    expect(invalidateAccess.mock.invocationCallOrder[0])
      .toBeGreaterThan(client.query.mock.invocationCallOrder[commitOrder]);
  });
});

describe('deactivate', () => {
  it('revokes refresh tokens and marks sessions revoked', async () => {
    await service.deactivate(7, 9);
    expect(deps.users.setActive).toHaveBeenCalledWith(client, 9, false);
    expect(deps.auth.revokeAllUserTokens).toHaveBeenCalledWith(9, expect.any(String));
    expect(deps.userRepo.markSessionsRevoked).toHaveBeenCalledWith(9);
    expect(invalidateAccess).toHaveBeenCalledWith(9);
  });
});

describe('invite', () => {
  it('requires a name when the account is not linked to a member', async () => {
    await expect(service.invite(7, { email: 'nou@example.ro', roleIds: [] })).rejects.toMatchObject({
      statusCode: 400, message: 'Numele este obligatoriu când contul nu e legat de un membru.',
    });
  });

  it('gives member plus the chosen roles, logs user_invited and sends a reset link without exposing a password', async () => {
    const result = await service.invite(7, { email: 'nou@example.ro', displayName: 'Voluntar Nou', roleIds: [2] });
    expect(result).toEqual({ userId: 30 });
    const created = deps.users.createInvited.mock.calls[0][1];
    expect(created.passwordHash).toMatch(/^\$2[aby]\$/);
    const assigned = deps.users.assignRole.mock.calls.map(c => c[2]);
    expect(assigned.sort()).toEqual([2, 4]);
    expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({ action: 'user_invited', targetUserId: 30 }));
    expect(deps.auth.requestPasswordReset).toHaveBeenCalledWith('nou@example.ro', { invitation: true });
  });
});

describe('changeEmail', () => {
  const PLACEHOLDER_USER = { id: 9, email: '40712345678@temp.church.ro', hasRealEmail: false, roles: [MEMBER_ROLE], isActive: true };

  it('replaces a placeholder address on the account and logs the change', async () => {
    deps.users.findById.mockResolvedValue(PLACEHOLDER_USER);
    await service.changeEmail(7, 9, ' Ana@Example.ro ');
    expect(deps.users.setEmail).toHaveBeenCalledWith(client, 9, 'ana@example.ro');
    expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({
      action: 'user_email_changed', targetUserId: 9, details: { from: null, to: 'ana@example.ro' },
    }));
    expect(invalidateAccess).toHaveBeenCalledWith(9);
  });

  it('refuses an address another account already uses', async () => {
    deps.userRepo.findByEmail.mockResolvedValue({ id: 12 });
    await expect(service.changeEmail(7, 9, 'altul@example.ro')).rejects.toMatchObject({ statusCode: 409 });
    expect(deps.users.setEmail).not.toHaveBeenCalled();
  });

  it('refuses a placeholder address', async () => {
    await expect(service.changeEmail(7, 9, '4071@temp.church.ro')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('syncEmailFromMember', () => {
  it('lets a non-admin replace a placeholder address from the member file', async () => {
    deps.userRepo.findByMemberId.mockResolvedValue({ id: 9, email: '4071@temp.church.ro' });
    deps.users.findById.mockResolvedValue({ id: 9, email: '4071@temp.church.ro', hasRealEmail: false, roles: [MEMBER_ROLE], isActive: true });
    await service.syncEmailFromMember({ id: 7, isAdmin: false }, 42, 'ana@example.ro');
    expect(deps.users.setEmail).toHaveBeenCalledWith(client, 9, 'ana@example.ro');
  });

  it('keeps a real sign-in address when a non-admin edits the member file', async () => {
    deps.userRepo.findByMemberId.mockResolvedValue({ id: 9, email: 'ion@example.ro' });
    await service.syncEmailFromMember({ id: 7, isAdmin: false }, 42, 'atacator@example.ro');
    expect(deps.users.setEmail).not.toHaveBeenCalled();
  });

  it('never lets a non-admin change an administrator account, even with a placeholder', async () => {
    deps.userRepo.findByMemberId.mockResolvedValue({ id: 9, email: '4071@temp.church.ro' });
    deps.users.findById.mockResolvedValue({ id: 9, email: '4071@temp.church.ro', hasRealEmail: false, roles: [ADMIN_ROLE], isActive: true });
    await service.syncEmailFromMember({ id: 7, isAdmin: false }, 42, 'ana@example.ro');
    expect(deps.users.setEmail).not.toHaveBeenCalled();
  });

  it('moves a real address too when an admin edits the member file', async () => {
    deps.userRepo.findByMemberId.mockResolvedValue({ id: 9, email: 'ion@example.ro' });
    await service.syncEmailFromMember({ id: 1, isAdmin: true }, 42, 'ion.nou@example.ro');
    expect(deps.users.setEmail).toHaveBeenCalledWith(client, 9, 'ion.nou@example.ro');
  });
});

describe('senior pastor role', () => {
  const byPick = 'Rolul Pastor principal se schimbă din pagina Slujitori biserică, la Semnatari documente.';

  it('is never assigned or revoked by hand', async () => {
    await expect(service.assignRole(7, 9, 5)).rejects.toMatchObject({ statusCode: 400, message: byPick });
    await expect(service.revokeRole(7, 9, 5)).rejects.toMatchObject({ statusCode: 400, message: byPick });
    expect(deps.users.assignRole).not.toHaveBeenCalled();
    expect(deps.users.revokeRole).not.toHaveBeenCalled();
  });

  it('cannot be picked in an invitation', async () => {
    await expect(service.invite(7, { email: 'nou@example.ro', displayName: 'Nou', roleIds: [5] }))
      .rejects.toMatchObject({ statusCode: 400, message: byPick });
    expect(deps.users.createInvited).not.toHaveBeenCalled();
  });

  it('follows the member file when an account is linked to it', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (/FROM roles WHERE name/.test(sql)) return { rows: [{ id: 5, display_name: 'Pastor principal' }] };
      if (/FROM church_settings/.test(sql)) return { rows: [{ id: 9 }] };
      if (/INSERT INTO user_roles/.test(sql)) return { rowCount: 1, rows: [] };
      return { rows: [] };
    });
    await service.linkMember({ id: 7, roles: ['admin'], isAdmin: true }, 9, 12);
    const insert = client.query.mock.calls.find(([sql]) => /INSERT INTO user_roles/.test(String(sql)));
    expect(insert?.[1]).toEqual([9, 5, 7]);
    expect(invalidateAccess).toHaveBeenCalledWith(9);
  });
  describe('linking a member who already holds a leading position', () => {
    const leaders = (holders: boolean) => ({
      types: { findByMemberId: vi.fn(async () => ({ name: 'Pastor', leads_church: true })) },
      accounts: { roleHolderExists: vi.fn(async () => holders), leadingServantExists: vi.fn(async () => true), hasTemporaryPassword: vi.fn(async () => false), markLeaderRolePending: vi.fn() },
      users: deps.users, roles: deps.roles, audit: deps.audit,
    });

    it('grants the Pastor role when the actor may manage leaders, and logs it', async () => {
      client.query.mockResolvedValue({ rows: [] });
      await new AccessUserService({ ...deps, leaders: leaders(true) } as never)
        .linkMember({ id: 7, roles: ['pastor'], isAdmin: false }, 9, 12);
      expect(deps.users.assignRole).toHaveBeenCalledWith(client, 9, 2, 7);
      expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({ action: 'role_assigned', targetUserId: 9 }));
    });

    it('grants nothing when the actor may not', async () => {
      client.query.mockResolvedValue({ rows: [] });
      await new AccessUserService({ ...deps, leaders: leaders(true) } as never)
        .linkMember({ id: 7, roles: ['secretary'], isAdmin: false }, 9, 12);
      expect(deps.users.assignRole).not.toHaveBeenCalledWith(client, 9, 2, 7);
    });
  });
});
