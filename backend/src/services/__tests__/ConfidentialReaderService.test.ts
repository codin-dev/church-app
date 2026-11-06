import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { ConfidentialReaderService } from '../ConfidentialReaderService';
import type { ConfidentialReaderRepository } from '../../repositories/ConfidentialReaderRepository';
import type { ConfidentialLogRepository } from '../../repositories/ConfidentialLogRepository';

function makeRepository() {
  return {
    findLetter: vi.fn(async (letterId: number) => (letterId === 404 ? null : { is_confidential: letterId !== 11 })),
    listForLetter: vi.fn(async () => [
      { member_id: 4, name: 'Tamara Dobre', has_account: false, granted_by_name: 'Florin Stan', granted_at: new Date('2026-10-28T10:00:00Z') },
    ]),
    memberExists: vi.fn(async (memberId: number) => memberId !== 99),
    memberIsPastor: vi.fn(async (memberId: number) => memberId === 8),
    add: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    copy: vi.fn(async () => undefined),
  };
}

function makeLog() {
  return {
    recordRead: vi.fn(async () => undefined),
    readsFor: vi.fn(async () => [
      { user_name: 'Florentina Enache', action: 'opened', is_recipient: false, created_at: new Date('2026-10-28T08:14:00Z') },
    ]),
    recordAccessChange: vi.fn(async () => undefined),
    accessHistory: vi.fn(async () => []),
    pastors: vi.fn(async () => [
      { user_id: 1, name: 'Florin Stan', assigned_at: new Date('2026-01-05T10:00:00Z'), assigned_by: 9, assigned_by_name: 'Ion Admin', given_on_claim: false },
      { user_id: 2, name: 'Dan Dobre', assigned_at: new Date('2026-10-28T09:00:00Z'), assigned_by: 2, assigned_by_name: 'Dan Dobre' },
    ]),
  };
}

const PASTOR = { id: 1, roles: ['pastor'] };
const ADMIN = { id: 2, roles: ['admin'] };

const service = (repository = makeRepository(), log = makeLog()) =>
  new ConfidentialReaderService(repository as unknown as ConfidentialReaderRepository, log as unknown as ConfidentialLogRepository);

describe('ConfidentialReaderService', () => {
  it('gives no confidential access by position: only the Pastor role does', async () => {
    // An account of a member holding the position, without the Pastor role
    await expect(service().accessFor({ id: 7, roles: ['member'] })).resolves.toBe('none');
    await expect(service().accessFor(PASTOR)).resolves.toBe('full');
  });

  it('lets a pastor give one letter to a member who holds the position but not the Pastor role', async () => {
    const repository = makeRepository();
    await service(repository).add(PASTOR, 10, 5);
    expect(repository.memberIsPastor).toHaveBeenCalledWith(5);
    expect(repository.add).toHaveBeenCalledWith(10, 5, 1);
  });

  it('lets a pastor give one letter to any member, with or without an account', async () => {
    const repository = makeRepository();
    await service(repository).add(PASTOR, 10, 5);
    expect(repository.add).toHaveBeenCalledWith(10, 5, 1);
  });

  it('lists who may read a letter, saying who has no account yet', async () => {
    await expect(service().list(PASTOR, 10)).resolves.toEqual([
      { memberId: 4, name: 'Tamara Dobre', hasAccount: false, grantedByName: 'Florin Stan', grantedAt: '2026-10-28T10:00:00.000Z' },
    ]);
  });

  it('gives no readers to an ordinary or missing letter', async () => {
    const repository = makeRepository();
    await expect(service(repository).add(PASTOR, 11, 5)).rejects.toThrow('Scrisoarea nu a fost găsită');
    await expect(service(repository).list(PASTOR, 404)).rejects.toThrow('Scrisoarea nu a fost găsită');
    expect(repository.add).not.toHaveBeenCalled();
  });

  it('refuses a member who does not exist', async () => {
    const repository = makeRepository();
    await expect(service(repository).add(PASTOR, 10, 99)).rejects.toThrow('Membrul nu a fost găsit');
    expect(repository.add).not.toHaveBeenCalled();
  });

  it('refuses a member who is a pastor already', async () => {
    const repository = makeRepository();
    await expect(service(repository).add(PASTOR, 10, 8)).rejects.toThrow('Este pastor');
    expect(repository.add).not.toHaveBeenCalled();
  });

  it('keeps the admin and the secretary out, even to add themselves', async () => {
    const repository = makeRepository();
    await expect(service(repository).add(ADMIN, 10, 3)).rejects.toThrow('Doar pastorii');
    await expect(service(repository).add({ id: 3, roles: ['secretary'] }, 10, 2)).rejects.toThrow('Doar pastorii');
    await expect(service(repository).list(ADMIN, 10)).rejects.toThrow('Doar pastorii');
    expect(repository.add).not.toHaveBeenCalled();
  });

  it('carries the readers over to the letter that replaces this one', async () => {
    const repository = makeRepository();
    await service(repository).copyReaders(10, 12);
    expect(repository.copy).toHaveBeenCalledWith(10, 12);
  });

  describe('logs', () => {
    const make = () => {
      const repository = makeRepository();
      const log = makeLog();
      const service = new ConfidentialReaderService(
        repository as unknown as ConfidentialReaderRepository, log as unknown as ConfidentialLogRepository);
      return { repository, log, service };
    };

    it('writes down who added or removed a reader', async () => {
      const { log, service } = make();
      await service.add(PASTOR, 10, 5);
      await service.remove(PASTOR, 10, 5);
      expect(log.recordAccessChange).toHaveBeenCalledWith(1, 'reader_added', { letterId: 10, memberId: 5 });
      expect(log.recordAccessChange).toHaveBeenCalledWith(1, 'reader_removed', { letterId: 10, memberId: 5 });
    });

    it('writes down each reading of a confidential letter, and only of those', async () => {
      const { log, service } = make();
      await service.recordRead({ id: 10, is_confidential: true }, 3, 'opened');
      await service.recordRead({ id: 11, is_confidential: false }, 3, 'opened');
      await service.recordRead({ id: 10, is_confidential: true }, 4, 'downloaded', true);
      expect(log.recordRead).toHaveBeenCalledTimes(2);
      expect(log.recordRead).toHaveBeenCalledWith(10, 3, 'opened', false);
      expect(log.recordRead).toHaveBeenCalledWith(10, 4, 'downloaded', true);
    });

    it('shows a letter\'s readings to pastors only', async () => {
      const { service } = make();
      await expect(service.reads(PASTOR, 10)).resolves.toEqual([
        { userName: 'Florentina Enache', action: 'opened', isRecipient: false, at: '2026-10-28T08:14:00.000Z' },
      ]);
      await expect(service.reads(ADMIN, 10)).rejects.toThrow('Doar pastorii');
    });

    it('marks a pastor who gave themselves the role', async () => {
      const { service } = make();
      const { pastors } = await service.overview(PASTOR);
      expect(pastors).toEqual([
        { userId: 1, name: 'Florin Stan', assignedAt: '2026-01-05T10:00:00.000Z', assignedByName: 'Ion Admin', selfAssigned: false, givenOnClaim: false },
        { userId: 2, name: 'Dan Dobre', assignedAt: '2026-10-28T09:00:00.000Z', assignedByName: 'Dan Dobre', selfAssigned: true, givenOnClaim: false },
      ]);
    });

    it('keeps the overview from the admin', async () => {
      const { service } = make();
      await expect(service.overview(ADMIN)).rejects.toThrow('Doar pastorii');
    });
  });
});
