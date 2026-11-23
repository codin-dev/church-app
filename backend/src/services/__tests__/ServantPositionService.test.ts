import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invalidateAccess } = vi.hoisted(() => ({ invalidateAccess: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../access/accessCache', () => ({ invalidateAccess }));
// The unit of work: one fake transaction client; a failure inside it reaches the caller
vi.mock('../../audit/actor', () => ({
  withAuditActor: vi.fn(async (_actor: unknown, work: (c: unknown) => unknown) => work({ tx: true })),
}));

vi.mock('../../repositories/AccessRoleRepository', () => ({
  AccessRoleRepository: class { findByKey = vi.fn(async () => ({ id: 20, key: 'pastor', displayName: 'Pastor', isSystem: true })); },
}));
vi.mock('../../access/seniorPastorRole', () => ({ syncSeniorPastorRole: vi.fn(async () => []) }));

import { ServantPositionService } from '../ServantPositionService';
import type { ServantTypeRow } from '../../repositories/ServantTypeRepository';

const type = (name: string, over: Partial<ServantTypeRow> = {}): ServantTypeRow => ({
  id: 1, name, sort_order: 1, leads_church: false, signs_documents: false, requires_male: true, member_count: 0, ...over,
});
const LEADER = type('Pastor', { leads_church: true, signs_documents: true });
const LEADER_2 = type('Episcop', { id: 2, leads_church: true, signs_documents: true });
const DEACON = type('Diacon', { id: 3 });

const PASTOR = { id: 1, roles: ['pastor'], isAdmin: false };
const SECRETARY = { id: 2, roles: ['secretary'], isAdmin: false };
const ADMIN = { id: 3, roles: ['admin'], isAdmin: true };
const ACCOUNT = 50;
const MEMBER = 10;

function setup(opts: { current?: ServantTypeRow | null; target?: ServantTypeRow | null; account?: number | null; holders?: boolean; actorMember?: number | null; senior?: boolean } = {}) {
  const types = {
    assertMemberCanHold: vi.fn(async () => opts.target ?? DEACON),
  };
  const typeRepository = { findByMemberId: vi.fn(async () => opts.current ?? null) };
  const accounts = {
    roleHolderExists: vi.fn(async () => opts.holders ?? true), leadingServantExists: vi.fn(async () => true),
    accountOfMember: vi.fn(async () => (opts.account === undefined ? ACCOUNT : opts.account)),
    memberOfUser: vi.fn(async () => opts.actorMember ?? null),
    hasTemporaryPassword: vi.fn(async () => false),
    markLeaderRolePending: vi.fn(async () => undefined),
    clearLeaderRolePending: vi.fn(async () => undefined),
  };
  const members = {
    findByIdIncludingDeleted: vi.fn(async () => ({ id: MEMBER, deleted: false, is_registered_member: true, gender: 'M' })),
    updateChurchPosition: vi.fn(async () => undefined),
  };
  const users = { assignRole: vi.fn(async () => true), revokeRole: vi.fn(async () => true) };
  const audit = { insert: vi.fn(async () => undefined) };
  const roles = { findByKey: vi.fn(async () => ({ id: 20, key: 'pastor', displayName: 'Pastor', isSystem: true })) };
  const signatories = { isSeniorPastor: vi.fn(async () => opts.senior ?? false) };
  const service = new ServantPositionService(
    members as never, types as never, typeRepository as never, accounts as never,
    signatories as never, users as never, roles as never, audit as never
  );
  return { service, members, users, audit, accounts, types };
}

beforeEach(() => invalidateAccess.mockClear());

describe('ServantPositionService', () => {
  it('grants the Pastor role to the account when the position leads the church, and writes it to the access history', async () => {
    const { service, users, audit, members } = setup({ target: LEADER, current: null });
    await service.setPosition(PASTOR, MEMBER, 'Pastor');
    expect(members.updateChurchPosition).toHaveBeenCalledWith(MEMBER, 'Pastor', 1, { tx: true });
    expect(users.assignRole).toHaveBeenCalledWith({ tx: true }, ACCOUNT, 20, 1);
    expect(audit.insert).toHaveBeenCalledWith({ tx: true }, expect.objectContaining({
      actorUserId: 1, action: 'role_assigned', targetUserId: ACCOUNT, targetRoleId: 20,
    }));
    expect(invalidateAccess).toHaveBeenCalledWith(ACCOUNT);
  });

  it('revokes the role when the position is removed, or changed to one that does not lead', async () => {
    for (const target of [null, DEACON]) {
      const { service, users, audit } = setup({ current: LEADER, target });
      await service.setPosition(PASTOR, MEMBER, target ? 'Diacon' : null);
      expect(users.revokeRole).toHaveBeenCalledWith({ tx: true }, ACCOUNT, 20);
      expect(audit.insert).toHaveBeenCalledWith({ tx: true }, expect.objectContaining({ action: 'role_revoked', targetUserId: ACCOUNT }));
    }
  });

  it('keeps the role when moving between two leading types', async () => {
    const { service, users, audit, members } = setup({ current: LEADER, target: LEADER_2 });
    await service.setPosition(PASTOR, MEMBER, 'Episcop');
    expect(members.updateChurchPosition).toHaveBeenCalled();
    expect(users.assignRole).not.toHaveBeenCalled();
    expect(users.revokeRole).not.toHaveBeenCalled();
    expect(audit.insert).not.toHaveBeenCalled();
  });

  it('changes no role for a member without an account, or between non-leading types', async () => {
    const noAccount = setup({ target: LEADER, account: null });
    await noAccount.service.setPosition(PASTOR, MEMBER, 'Pastor');
    expect(noAccount.users.assignRole).not.toHaveBeenCalled();
    expect(noAccount.members.updateChurchPosition).toHaveBeenCalled();

    const plain = setup({ current: DEACON, target: type('Prezbiter', { id: 4 }) });
    await plain.service.setPosition(SECRETARY, MEMBER, 'Prezbiter');
    expect(plain.audit.insert).not.toHaveBeenCalled();
  });

  it('refuses a secretary a leading position, but lets her manage the others', async () => {
    const grant = setup({ target: LEADER });
    await expect(grant.service.setPosition(SECRETARY, MEMBER, 'Pastor')).rejects.toThrow('Doar un utilizator cu rolul Pastor');
    expect(grant.members.updateChurchPosition).not.toHaveBeenCalled();

    const remove = setup({ current: LEADER, target: null });
    await expect(remove.service.setPosition(SECRETARY, MEMBER, null)).rejects.toThrow('Doar un utilizator cu rolul Pastor');
    expect(remove.users.revokeRole).not.toHaveBeenCalled();

    const other = setup({ target: DEACON });
    await other.service.setPosition(SECRETARY, MEMBER, 'Diacon');
    expect(other.members.updateChurchPosition).toHaveBeenCalled();
  });

  it('refuses giving oneself a leading position, even to a Pastor role holder', async () => {
    const { service, members } = setup({ target: LEADER, current: DEACON, actorMember: MEMBER });
    await expect(service.setPosition(PASTOR, MEMBER, 'Pastor')).rejects.toThrow('Nu vă puteți da singur');
    expect(members.updateChurchPosition).not.toHaveBeenCalled();
  });

  it('lets the sole administrator of a fresh install give themselves a leading position, and records the actor', async () => {
    const { service, users, audit } = setup({ target: LEADER, current: DEACON, actorMember: MEMBER, holders: false, account: ADMIN.id });
    await service.setPosition(ADMIN, MEMBER, 'Pastor');
    expect(users.assignRole).toHaveBeenCalledWith({ tx: true }, ADMIN.id, 20, ADMIN.id);
    expect(audit.insert).toHaveBeenCalledWith({ tx: true }, expect.objectContaining({
      actorUserId: ADMIN.id, action: 'role_assigned', targetUserId: ADMIN.id,
    }));
  });

  it('refuses self-grant to an administrator or secretary once a Pastor role holder exists', async () => {
    const admin = setup({ target: LEADER, current: DEACON, actorMember: MEMBER, holders: true });
    await expect(admin.service.setPosition(ADMIN, MEMBER, 'Pastor')).rejects.toThrow('Doar un utilizator cu rolul Pastor');
    const secretary = setup({ target: LEADER, current: DEACON, actorMember: MEMBER, holders: true });
    await expect(secretary.service.setPosition(SECRETARY, MEMBER, 'Pastor')).rejects.toThrow('Doar un utilizator cu rolul Pastor');
    expect(admin.users.assignRole).not.toHaveBeenCalled();
    expect(secretary.users.assignRole).not.toHaveBeenCalled();
  });

  it('lets a leader remove their own position when the senior-pastor guard allows it', async () => {
    const free = setup({ current: LEADER, target: null, actorMember: MEMBER });
    await free.service.setPosition(PASTOR, MEMBER, null);
    expect(free.users.revokeRole).toHaveBeenCalled();

    const senior = setup({ current: LEADER, target: null, actorMember: MEMBER, senior: true });
    await expect(senior.service.setPosition(PASTOR, MEMBER, null)).rejects.toThrow('Este pastorul principal');
  });

  it('refuses the senior pastor a move to a type that does not lead the church', async () => {
    const { service } = setup({ current: LEADER, target: type('Semnatar', { id: 5, signs_documents: true }), senior: true });
    await expect(service.setPosition(PASTOR, MEMBER, 'Semnatar')).rejects.toThrow('Este pastorul principal');
  });

  it('lets an administrator do it on a fresh install, where nobody holds the Pastor role', async () => {
    const fresh = setup({ target: LEADER, holders: false });
    await fresh.service.setPosition(ADMIN, MEMBER, 'Pastor');
    expect(fresh.users.assignRole).toHaveBeenCalled();

    const installed = setup({ target: LEADER, holders: true });
    await expect(installed.service.setPosition(ADMIN, MEMBER, 'Pastor')).rejects.toThrow('Doar un utilizator cu rolul Pastor');
  });

  it('fails as a whole when the role change fails, and drops no cached access', async () => {
    const { service, audit } = setup({ target: LEADER });
    audit.insert.mockRejectedValueOnce(new Error('history is down'));
    await expect(service.setPosition(PASTOR, MEMBER, 'Pastor')).rejects.toThrow('history is down');
    expect(invalidateAccess).not.toHaveBeenCalled();
  });
  describe('servants list', () => {
    const row = (over: Record<string, unknown>) => ({
      id: 1, first_name: 'A', last_name: 'B', full_name: 'A B', church_position: 'Pastor', email: null, phone_number: null,
      gender: 'M', leads_church: true, signs_documents: true,
      account_user_id: ACCOUNT, has_leader_role: false, leader_role_pending: false, ...over,
    });
    const rows = [
      row({ id: 1 }),
      row({ id: 2, has_leader_role: true }),
      row({ id: 3, leads_church: false, church_position: 'Diacon' }),
      row({ id: 4, account_user_id: null }),
      row({ id: 5, leader_role_pending: true }),
    ];
    const listed = async (withRoleFlags: boolean) => {
      const { service, members } = setup();
      (members as Record<string, unknown>).findAllServants = vi.fn(async () => rows);
      return service.listServants(withRoleFlags);
    };

    it('a leading member with an account and no Pastor role is flagged', async () => {
      const list = await listed(true);
      expect(list.map(s => s.leaderWithoutRole)).toEqual([true, false, false, false, true]);
      expect(list[0]).toMatchObject({ accountUserId: ACCOUNT, leaderRoleName: 'Pastor', rolePendingPasswordChange: false });
      expect(list[4].rolePendingPasswordChange).toBe(true);
    });

    it('a leader with no account is not flagged as missing a role', async () => {
      const list = await listed(true);
      expect(list[3]).not.toHaveProperty('accountUserId');
      expect(list[3].leaderWithoutRole).toBe(false);
    });

    it('the role flags and the account reach only users who can manage leaders', async () => {
      const list = await listed(false);
      for (const servant of list) {
        for (const key of ['leaderWithoutRole', 'accountUserId', 'leaderRoleName', 'rolePendingPasswordChange']) expect(servant).not.toHaveProperty(key);
        expect(servant).not.toHaveProperty('account_user_id');
        expect(servant).not.toHaveProperty('has_leader_role');
      }
    });
  });

  it("role messages use the role's own name, not the type's title", async () => {
    const { service, accounts, users } = setup({ target: LEADER, current: null, holders: false });
    accounts.hasTemporaryPassword.mockResolvedValue(true);
    (service as unknown as { roles: { findByKey: unknown } }).roles.findByKey =
      vi.fn(async () => ({ id: 20, key: 'pastor', displayName: 'Păstor de test', isSystem: true }));
    const result = await service.setPosition(ADMIN, MEMBER, 'Pastor');
    expect(result.roleWithheldMessage).toContain('Rolul Păstor de test');
    expect(users.assignRole).not.toHaveBeenCalled();
  });
});
