vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: async () => ({ query: vi.fn(), release: vi.fn() }) } }));
import { beforeEach, describe, expect, it, vi } from 'vitest';



import { ScheduleService } from '../ScheduleService';
import { SingingService } from '../SingingService';

const PUBLISHED_MESSAGE = 'Programarea este publicată. Treceți-o în ciornă înainte de a o genera din nou.';

function makeHooks() {
  const after = vi.fn();
  return {
    after,
    hooks: {
      touching: vi.fn(async () => after),
      deleting: vi.fn(async () => after),
      statusChanging: vi.fn(async () => after),
      published: vi.fn(),
    },
  };
}

describe('ScheduleService and notifications', () => {
  let repository: Record<string, ReturnType<typeof vi.fn>>;
  let h: ReturnType<typeof makeHooks>;
  let service: ScheduleService;

  beforeEach(() => {
    repository = {
      findById: vi.fn(async () => ({ id: 3, status: 'published', config: {}, slots: [] })),
      deleteSlotsBySchedule: vi.fn(),
      updateSlot: vi.fn(async () => undefined),
      updateStatus: vi.fn(async () => undefined),
      publish: vi.fn(async () => true),
      delete: vi.fn(async () => undefined),
    };
    h = makeHooks();
    service = new ScheduleService(repository as never, h.hooks as never);
  });

  it('refuses to regenerate a published schedule', async () => {
    await expect(service.generateSlots(3)).rejects.toThrow(PUBLISHED_MESSAGE);
    expect(repository.deleteSlotsBySchedule).not.toHaveBeenCalled();
  });

  it('runs the hook around a slot edit', async () => {
    await service.updateSlot(8, 4);
    expect(h.hooks.touching).toHaveBeenCalledWith({ kind: 'preachingSlot', id: 8 });
    expect(repository.updateSlot).toHaveBeenCalledWith(8, 4);
    expect(h.after).toHaveBeenCalledTimes(1);
    expect(repository.updateSlot.mock.invocationCallOrder[0]).toBeLessThan(h.after.mock.invocationCallOrder[0]);
  });

  it('announces a publish only when it really published', async () => {
    await service.updateStatus(3, 'published');
    expect(h.hooks.published).toHaveBeenCalledWith('preaching', 3);
    repository.publish.mockResolvedValue(false);
    await service.updateStatus(3, 'published');
    expect(h.hooks.published).toHaveBeenCalledTimes(1);
  });

  it('says nothing when moving back to draft', async () => {
    await service.updateStatus(3, 'draft');
    expect(h.hooks.published).not.toHaveBeenCalled();
    expect(repository.updateStatus).toHaveBeenCalledWith(3, 'draft');
  });

  it('runs the delete hook around the deletion', async () => {
    await service.deleteSchedule(3);
    expect(h.hooks.deleting).toHaveBeenCalledWith('preaching', 3);
    expect(repository.delete).toHaveBeenCalledWith(3);
    expect(h.after).toHaveBeenCalledTimes(1);
  });
});

describe('SingingService and notifications', () => {
  let repo: Record<string, ReturnType<typeof vi.fn>>;
  let h: ReturnType<typeof makeHooks>;
  let service: SingingService;

  beforeEach(() => {
    repo = {
      updateScheduleStatus: vi.fn(async () => undefined),
      deleteSchedule: vi.fn(async () => undefined),
    };
    h = makeHooks();
    service = new SingingService(repo as never, h.hooks as never);
  });

  it('runs the status and delete hooks', async () => {
    await service.updateScheduleStatus(5, 'published');
    expect(h.hooks.statusChanging).toHaveBeenCalledWith('singing', 5, 'published');
    await service.deleteSchedule(5);
    expect(h.hooks.deleting).toHaveBeenCalledWith('singing', 5);
    expect(h.after).toHaveBeenCalledTimes(2);
  });
});
