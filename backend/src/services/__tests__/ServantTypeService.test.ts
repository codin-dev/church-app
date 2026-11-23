import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../repositories/AccessRoleRepository', () => ({
  AccessRoleRepository: class { findByKey = vi.fn(async () => ({ id: 20, key: 'pastor', displayName: 'Pastor', isSystem: true })); },
}));
vi.mock('../../audit/actor', () => ({ withAuditActor: vi.fn(async (_actor: unknown, work: (c: unknown) => unknown) => work({})) }));

import { ServantTypeService } from '../ServantTypeService';
import type { ServantTypeRepository, ServantTypeRow } from '../../repositories/ServantTypeRepository';

const type = (over: Partial<ServantTypeRow>): ServantTypeRow => ({
  id: 1, name: 'Pastor', sort_order: 1, leads_church: true, signs_documents: true,
  requires_male: true, member_count: 0, ...over,
});

function setup(rows: ServantTypeRow[], senior: { memberId: number; typeId: number } | null = null) {
  const repository = {
    list: vi.fn(async () => [...rows].sort((a, b) => a.sort_order - b.sort_order)),
    findById: vi.fn(async (id: number) => rows.find(r => r.id === id) ?? null),
    findByName: vi.fn(async (name: string) => rows.find(r => r.name === name) ?? null),
    findByNameIgnoringCase: vi.fn(async (name: string) => rows.find(r => r.name.toLowerCase() === name.toLowerCase()) ?? null),
    findByMemberId: vi.fn(async (memberId: number) => (senior && senior.memberId === memberId ? rows.find(r => r.id === senior.typeId) ?? null : null)),
    nextSortOrder: vi.fn(async () => 10),
    create: vi.fn(async (v: Record<string, unknown>) => type({ id: 99, name: v.name as string })),
    update: vi.fn(async (id: number, v: Record<string, unknown>) => type({ id, name: v.name as string })),
    delete: vi.fn(async () => undefined),
    clearPosition: vi.fn(async () => undefined),
  };
  const signatories = {
    getSignatories: vi.fn(async () => ({ seniorPastor: senior ? { id: senior.memberId, full_name: 'X' } : null, secretary: null })),
  };
  const accounts = { roleHolderExists: vi.fn(async () => true), leadingServantExists: vi.fn(async () => true), accountsHoldingPosition: vi.fn(async () => [] as number[]) };
  const service = new ServantTypeService(
    repository as unknown as ServantTypeRepository,
    signatories as never,
    accounts as never,
  );
  return { service, repository, accounts };
}

const PASTOR_ACTOR = { id: 7, roles: ['pastor'], isAdmin: false };
const SECRETARY = { id: 8, roles: ['secretary'], isAdmin: false };
const ADMIN = { id: 9, roles: ['admin'], isAdmin: true };

const input = (over: Record<string, unknown> = {}) => ({
  name: 'Preot', sortOrder: 1, leadsChurch: true, signsDocuments: true, requiresMale: true, ...over,
});

describe('ServantTypeService', () => {
  it('requires_male only applies to types that require it', async () => {
    const { service } = setup([type({ id: 1, name: 'Diacon', requires_male: true }), type({ id: 2, name: 'Cântăreț', requires_male: false })]);
    await expect(service.assertMemberCanHold('Cântăreț', 'F')).resolves.toMatchObject({ name: 'Cântăreț' });
    await expect(service.assertMemberCanHold('Diacon', 'M')).resolves.toMatchObject({ name: 'Diacon' });
    await expect(service.assertMemberCanHold('Diacon', 'F')).rejects.toThrow('Doar membrii de gen masculin pot fi desemnați ca slujitori');
  });

  it('refuses a position that is not a type', async () => {
    const { service } = setup([type({})]);
    await expect(service.assertMemberCanHold('Necunoscut', 'M')).rejects.toThrow('Tipul de slujitor nu există');
  });

  it('refuses deleting a type in use', async () => {
    const { service, repository } = setup([type({ id: 1, name: 'Diacon', member_count: 4 }), type({ id: 2, name: 'Cântăreț', member_count: 0 })]);
    await expect(service.delete(1, PASTOR_ACTOR)).rejects.toThrow('Tipul «Diacon» este folosit de 4 slujitori. Mutați-i mai întâi la alt tip sau eliminați-i din listă');
    expect(repository.delete).not.toHaveBeenCalled();
    await service.delete(2, PASTOR_ACTOR);
    expect(repository.clearPosition).toHaveBeenCalledWith('Cântăreț', expect.anything());
    expect(repository.delete).toHaveBeenCalledWith(2, expect.anything());
  });

  it('refuses a duplicate name ignoring case', async () => {
    const { service, repository } = setup([type({ id: 1, name: 'Pastor' }), type({ id: 2, name: 'Diacon' })]);
    await expect(service.create(input({ name: ' pastor ' }), PASTOR_ACTOR)).rejects.toThrow('Există deja un tip de slujitor cu acest nume');
    expect(repository.create).not.toHaveBeenCalled();
    await expect(service.update(2, input({ name: 'PASTOR' }), PASTOR_ACTOR)).rejects.toThrow('Există deja un tip de slujitor cu acest nume');
  });

  it('allows keeping the own name when editing the same type', async () => {
    const { service, repository } = setup([type({ id: 1, name: 'Pastor' })]);
    await service.update(1, input({ name: 'pastor' }), PASTOR_ACTOR);
    expect(repository.update).toHaveBeenCalled();
  });

  it('the senior leader cannot lose the capability', async () => {
    const { service, repository } = setup([type({ id: 1, name: 'Preot' })], { memberId: 5, typeId: 1 });
    await expect(service.update(1, input({ signsDocuments: false }), PASTOR_ACTOR)).rejects.toThrow('Alegeți întâi alt pastor principal');
    await expect(service.update(1, input({ leadsChurch: false }), PASTOR_ACTOR)).rejects.toThrow('Alegeți întâi alt pastor principal');
    expect(repository.update).not.toHaveBeenCalled();
    // Other changes, a rename included, are fine
    await service.update(1, input({ name: 'Episcop', requiresMale: false }), PASTOR_ACTOR);
    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it('a senior can keep a type that lacks the capabilities only if it never had them', async () => {
    const { service, repository } = setup([type({ id: 1, name: 'Preot', leads_church: false, signs_documents: false })], { memberId: 5, typeId: 1 });
    await service.update(1, input({ leadsChurch: false, signsDocuments: false }), PASTOR_ACTOR);
    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it('removing the capability from another type is fine while a senior leader is set', async () => {
    const { service, repository } = setup([type({ id: 1, name: 'Preot' }), type({ id: 2, name: 'Prezbiter' })], { memberId: 5, typeId: 1 });
    await service.update(2, input({ name: 'Prezbiter', signsDocuments: false }), PASTOR_ACTOR);
    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it('refuses an empty or too long name', async () => {
    const { service } = setup([]);
    await expect(service.create(input({ name: '   ' }), PASTOR_ACTOR)).rejects.toThrow('Numele tipului este obligatoriu');
    await expect(service.create(input({ name: 'x'.repeat(256) }), PASTOR_ACTOR)).rejects.toThrow('Numele tipului are cel mult 255 de caractere');
  });

  it('puts a new type last when no order is given', async () => {
    const { service, repository } = setup([]);
    await service.create(input({ sortOrder: undefined }), PASTOR_ACTOR);
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ sortOrder: 10 }), expect.anything());
  });

  describe('which types lead the church', () => {
    const leader = type({ id: 1, name: 'Preot', leads_church: true });
    const plain = type({ id: 2, name: 'Diacon', leads_church: false });

    it('only a Pastor role holder can tick or untick leads_church', async () => {
      const { service, repository } = setup([leader, plain]);
      await expect(service.update(2, input({ name: 'Diacon', leadsChurch: true }), SECRETARY)).rejects.toThrow('Doar un utilizator cu rolul Pastor');
      await expect(service.update(1, input({ name: 'Preot', leadsChurch: false, signsDocuments: false }), SECRETARY)).rejects.toThrow('Doar un utilizator cu rolul Pastor');
      await expect(service.create(input({ name: 'Episcop', leadsChurch: true }), SECRETARY)).rejects.toThrow('Doar un utilizator cu rolul Pastor');
      expect(repository.update).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('a secretary can still edit everything else', async () => {
      const { service, repository } = setup([leader, plain]);
      await service.update(2, input({ name: 'Diaconi', leadsChurch: false, requiresMale: false }), SECRETARY);
      await service.create(input({ name: 'Cântăreț', leadsChurch: false }), SECRETARY);
      expect(repository.update).toHaveBeenCalledTimes(1);
      expect(repository.create).toHaveBeenCalledTimes(1);
    });

    it('an administrator can do it only while nobody holds the Pastor role', async () => {
      const fresh = setup([plain]);
      fresh.accounts.roleHolderExists.mockResolvedValue(false);
      await fresh.service.update(2, input({ name: 'Diacon', leadsChurch: true }), ADMIN);
      expect(fresh.repository.update).toHaveBeenCalled();

      const installed = setup([plain]);
      await expect(installed.service.update(2, input({ name: 'Diacon', leadsChurch: true }), ADMIN)).rejects.toThrow('Doar un utilizator cu rolul Pastor');
    });

    it('an administrator can also do it while no member holds a leading position', async () => {
      const noLeader = setup([plain]);
      noLeader.accounts.leadingServantExists.mockResolvedValue(false);
      await noLeader.service.update(2, input({ name: 'Diacon', leadsChurch: true }), ADMIN);
      expect(noLeader.repository.update).toHaveBeenCalled();
    });
  });
});
