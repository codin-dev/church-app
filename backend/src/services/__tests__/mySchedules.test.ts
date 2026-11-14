import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { MySchedulesService, monthsBefore, sortEntries, toSingingEntries } from '../mySchedules';

const base = {
  slot_id: 1, slot_date: '2026-12-06', group_id: 3, service_label: 'Dimineata', group_name: 'Trupa A',
  via: 'group' as const, is_floating: false, service_restriction: null, overridden: false,
};

describe('toSingingEntries', () => {
  it('keeps a regular group member', () => {
    expect(toSingingEntries([base])).toEqual([{ date: '2026-12-06', service: 'Dimineata', kind: 'singing', role: 'Cântări – Trupa A', roleKey: 'g:3' }]);
  });

  it('drops the other service for a floating singer with a restriction', () => {
    expect(toSingingEntries([{ ...base, service_label: 'Seara', is_floating: true, service_restriction: 'Dimineata' }])).toEqual([]);
  });

  it('keeps the restricted service itself', () => {
    expect(toSingingEntries([{ ...base, is_floating: true, service_restriction: 'Dimineata' }])).toHaveLength(1);
  });

  it('drops a member replaced or removed by an override', () => {
    expect(toSingingEntries([{ ...base, overridden: true }])).toEqual([]);
  });

  it('keeps a replacement and an extra', () => {
    expect(toSingingEntries([{ ...base, via: 'replacement' }, { ...base, slot_id: 2, via: 'extra' }])).toHaveLength(2);
  });

  it('lists a slot once when the member is both in the group and an extra', () => {
    expect(toSingingEntries([base, { ...base, via: 'extra' }])).toHaveLength(1);
  });
});

describe('sortEntries', () => {
  it('sorts by date, then service', () => {
    const e = (date: string, service: string) => ({ date, service, kind: 'preaching' as const, role: 'Predică', roleKey: 'rt:1' });
    expect(sortEntries([e('2026-12-13', 'Dimineata'), e('2026-12-06', 'Seara'), e('2026-12-06', 'Dimineata')]))
      .toEqual([e('2026-12-06', 'Dimineata'), e('2026-12-06', 'Seara'), e('2026-12-13', 'Dimineata')]);
  });
});

describe('MySchedulesService', () => {
  const preaching = { date: '2026-12-13', service: 'Dimineata', kind: 'preaching' as const, role: 'Predică', roleKey: 'rt:1' };
  const singingRow = {
    slot_id: 4, slot_date: '2026-12-06', group_id: 4, service_label: 'Seara', group_name: 'Trupa B',
    via: 'group' as const, is_floating: false, service_restriction: null, overridden: false,
  };
  const makeRepository = () => ({
    memberIdForUser: vi.fn(async () => 7 as number | null),
    preachingEntries: vi.fn(async () => [preaching]),
    singingCandidates: vi.fn(async () => [singingRow]),
    servedBefore: vi.fn(async () => false),
  });
  let repository: ReturnType<typeof makeRepository>;
  let moduleOn: ReturnType<typeof vi.fn>;
  let service: MySchedulesService;

  beforeEach(() => {
    repository = makeRepository();
    moduleOn = vi.fn(async () => true);
    service = new MySchedulesService(repository as never, moduleOn as never);
  });

  it('returns nothing for an account without a member', async () => {
    repository.memberIdForUser.mockResolvedValue(null);
    expect(await service.list(5, '2026-12-01')).toEqual([]);
    expect(repository.preachingEntries).not.toHaveBeenCalled();
  });

  it('leaves out singing when the songs module is off', async () => {
    moduleOn.mockImplementation(async (key: string) => key !== 'songs');
    expect(await service.list(5, '2026-12-01')).toEqual([preaching]);
    expect(repository.singingCandidates).not.toHaveBeenCalled();
    expect(repository.preachingEntries).toHaveBeenCalledWith(7, '2026-12-01');
  });

  it('leaves out preaching when the schedules module is off', async () => {
    moduleOn.mockImplementation(async (key: string) => key !== 'schedules');
    await service.list(5, '2026-12-01');
    expect(repository.preachingEntries).not.toHaveBeenCalled();
    expect(repository.singingCandidates).toHaveBeenCalledWith(7, '2026-12-01');
  });

  it('merges both kinds sorted by date', async () => {
    expect((await service.list(5, '2026-12-01')).map(e => e.date)).toEqual(['2026-12-06', '2026-12-13']);
  });

  it('lists the past three months before today, most recent first', async () => {
    const older = { ...preaching, date: '2026-10-04' };
    repository.preachingEntries.mockResolvedValue([older, preaching]);
    repository.singingCandidates.mockResolvedValue([]);
    const history = await service.history(5, '2027-01-10');
    expect(history.past.map(e => e.date)).toEqual(['2026-12-13', '2026-10-04']);
    expect(history.servedBefore).toBe(true);
    expect(repository.preachingEntries).toHaveBeenCalledWith(7, '2026-10-10', '2027-01-10');
    expect(repository.singingCandidates).toHaveBeenCalledWith(7, '2026-10-10', '2027-01-10');
    expect(repository.servedBefore).not.toHaveBeenCalled();
  });

  it('with nothing recent, asks whether the person ever served, for the kinds whose module is on', async () => {
    repository.preachingEntries.mockResolvedValue([]);
    repository.singingCandidates.mockResolvedValue([]);
    repository.servedBefore.mockResolvedValue(true);
    moduleOn.mockImplementation(async (key: string) => key !== 'songs');
    expect(await service.history(5, '2027-01-10')).toEqual({ past: [], servedBefore: true });
    expect(repository.servedBefore).toHaveBeenCalledWith(7, '2027-01-10', { preaching: true, singing: false });
  });

  it('history is empty for an account without a member', async () => {
    repository.memberIdForUser.mockResolvedValue(null);
    expect(await service.history(5, '2027-01-10')).toEqual({ past: [], servedBefore: false });
    expect(repository.servedBefore).not.toHaveBeenCalled();
  });
});

describe('monthsBefore', () => {
  it('goes back whole months, across a year', () => {
    expect(monthsBefore('2027-01-10', 3)).toBe('2026-10-10');
  });
});
