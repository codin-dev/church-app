import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { MySchedulesService, monthsBefore, sortEntries, toSingingEntries } from '../mySchedules';

it('maps one dual role to one participation', () => {
  expect(toSingingEntries([{ slot_date: '2026-12-06', service_label: 'Seara', team_role: 'organLead' }]))
    .toEqual([{ date: '2026-12-06', service: 'Seara', kind: 'singing', role: 'Cântări – Acompaniament și voce', roleKey: 'team:organVoice' }]);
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
    slot_date: '2026-12-06', service_label: 'Seara', team_role: 'lead' as const,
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

it('never exposes vocal parts in member labels or keys', () => {
  const roles = ['lead', 'backup', 'organLead', 'organBackup', 'organ'] as const;
  const entries = toSingingEntries(roles.map(team_role => ({ team_role, slot_date: '2027-01-03', service_label: 'Seara' })));
  expect(entries[0]).toEqual(entries[1]);
  expect(entries[2]).toEqual(entries[3]);
  expect(entries[4].role).toBe('Cântări – Acompaniament');
  expect(JSON.stringify(entries)).not.toMatch(/lead|backup|principal|fundal/i);
});
