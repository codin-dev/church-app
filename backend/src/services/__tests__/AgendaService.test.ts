import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: async () => ({ query: vi.fn(), release: vi.fn() }) } }));

import { AgendaService } from '../AgendaService';
import type { AgendaEventRow, AgendaRepository } from '../../repositories/AgendaRepository';

const ROW: AgendaEventRow = {
  id: 3, title: 'Nuntă Popescu', category: 'wedding', event_date: '2099-11-14', start_time: '15:00', end_time: null,
  location: 'Biserică', notes: null, responsible_user_id: null, responsible_name: null, created_by: 1,
  created_by_name: 'Ion', updated_at: new Date(),
};
const INPUT = {
  title: 'Nuntă Popescu', category: 'wedding' as const, eventDate: '2099-11-14', startTime: '15:00', endTime: null,
  location: 'Biserică', notes: null, responsibleUserId: null,
};

function makeRepository() {
  return {
    list: vi.fn(async () => [ROW]),
    findById: vi.fn(async () => ROW),
    create: vi.fn(async () => ROW),
    update: vi.fn(async () => ROW),
    delete: vi.fn(async () => undefined),
    claimReminders: vi.fn(async () => [ROW]),
    findPeopleWithPermission: vi.fn(async () => [{ user_id: 2, name: 'Teodor' }]),
    findPersonName: vi.fn(async () => 'Ion'),
    findFeedToken: vi.fn(async () => null as string | null),
    saveFeedToken: vi.fn(async () => undefined),
    useFeedToken: vi.fn(async () => null as { userId: number; roles: string[]; permissions: string[] } | null),
  };
}

describe('AgendaService', () => {
  let repository: ReturnType<typeof makeRepository>;
  let notifications: { changed: ReturnType<typeof vi.fn>; remind: ReturnType<typeof vi.fn> };
  let service: AgendaService;

  beforeEach(() => {
    repository = makeRepository();
    notifications = { changed: vi.fn(), remind: vi.fn(async () => undefined) };
    service = new AgendaService(repository as unknown as AgendaRepository, notifications as never, async () => true);
  });

  it('tells the other pastors about a new event', async () => {
    await service.create(INPUT, { id: 1 });
    expect(notifications.changed).toHaveBeenCalledWith('created', ROW, { id: 1, name: 'Ion' });
  });

  it('refuses someone without the agenda as the responsible person', async () => {
    await expect(service.create({ ...INPUT, responsibleUserId: 9 }, { id: 1 }))
      .rejects.toThrow('Persoana aleasă nu are acces la agendă');
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('stays quiet when an edit changes only the notes', async () => {
    await service.update(3, { ...INPUT, notes: 'aduce flori' }, { id: 1 });
    expect(notifications.changed).not.toHaveBeenCalled();
  });

  it('announces a moved date and restarts the reminder', async () => {
    repository.update.mockResolvedValue({ ...ROW, event_date: '2099-11-21' });
    await service.update(3, { ...INPUT, eventDate: '2099-11-21' }, { id: 1 });
    expect(repository.update).toHaveBeenCalledWith(3, expect.anything(), 1, true, false);
    expect(notifications.changed).toHaveBeenCalledWith('updated', expect.anything(), expect.anything());
  });

  it('does not announce deleting a past event', async () => {
    repository.findById.mockResolvedValue({ ...ROW, event_date: '2020-01-01' });
    await service.delete(3, { id: 1 });
    expect(repository.delete).toHaveBeenCalledWith(3);
    expect(notifications.changed).not.toHaveBeenCalled();
  });

  it('sends no reminders and claims none while the agenda module is off', async () => {
    service = new AgendaService(repository as unknown as AgendaRepository, notifications as never, async () => false);
    expect(await service.sendDueReminders(new Date('2026-10-28T17:00:00Z'))).toBe(0);
    expect(repository.claimReminders).not.toHaveBeenCalled();
    expect(notifications.remind).not.toHaveBeenCalled();
  });

  it('sends reminders only from the evening', async () => {
    expect(await service.sendDueReminders(new Date('2026-10-28T12:00:00Z'))).toBe(0);
    expect(repository.claimReminders).not.toHaveBeenCalled();
    expect(await service.sendDueReminders(new Date('2026-10-28T17:00:00Z'))).toBe(1);
    expect(repository.claimReminders).toHaveBeenCalledWith('2026-10-29');
    expect(notifications.remind).toHaveBeenCalledWith([ROW]);
  });

  it('keeps the feed link unless asked for a new one', async () => {
    repository.findFeedToken.mockResolvedValue('b'.repeat(48));
    expect(await service.feedToken(1, false)).toBe('b'.repeat(48));
    const renewed = await service.feedToken(1, true);
    expect(renewed).toMatch(/^[a-f0-9]{48}$/);
    expect(repository.saveFeedToken).toHaveBeenCalledWith(1, renewed);
  });

  it('closes the feed to someone who lost the agenda', async () => {
    repository.useFeedToken.mockResolvedValue({ userId: 1, roles: ['member'], permissions: [] });
    expect(await service.feed('a'.repeat(48))).toBeNull();
    repository.useFeedToken.mockResolvedValue({ userId: 1, roles: ['pastor'], permissions: ['view_agenda'] });
    expect(await service.feed('a'.repeat(48))).toContain('SUMMARY:Nuntă Popescu');
  });
});
