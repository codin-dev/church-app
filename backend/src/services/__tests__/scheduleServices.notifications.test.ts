vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: async () => ({ query: vi.fn(), release: vi.fn() }) } }));
import { beforeEach, describe, expect, it, vi } from 'vitest';



import { ScheduleService } from '../ScheduleService';
import { SingingGroupService } from '../SingingGroupService';

const PUBLISHED_MESSAGE = 'Programarea este publicată. Treceți-o în ciornă înainte de a o genera din nou.';

function makeHooks() {
  const after = vi.fn();
  return {
    after,
    hooks: {
      touching: vi.fn(async () => after),
      deleting: vi.fn(async () => after),
      rosterChanging: vi.fn(async () => after),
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

describe('SingingGroupService and notifications', () => {
  let repo: Record<string, ReturnType<typeof vi.fn>>;
  let h: ReturnType<typeof makeHooks>;
  let service: SingingGroupService;

  beforeEach(() => {
    repo = {
      findScheduleById: vi.fn(async () => ({ id: 5, status: 'published', config: {}, slots: [], overrides: [], extras: [] })),
      deleteSlotsBySchedule: vi.fn(),
      updateScheduleStatus: vi.fn(async () => undefined),
      deleteSchedule: vi.fn(async () => undefined),
      updateSlotGroup: vi.fn(async () => undefined),
      createManualOverride: vi.fn(async () => ({ id: 1 })),
      deleteOverride: vi.fn(async () => undefined),
      addSlotExtra: vi.fn(async () => ({ id: 1 })),
      deleteSlotExtra: vi.fn(async () => undefined),
      addMember: vi.fn(async () => ({ id: 1 })),
      updateMember: vi.fn(async () => undefined),
      removeMember: vi.fn(async () => undefined),
    };
    h = makeHooks();
    service = new SingingGroupService(repo as never, h.hooks as never);
  });

  it('refuses to regenerate a published schedule', async () => {
    await expect(service.generateSlots(5)).rejects.toThrow(PUBLISHED_MESSAGE);
    expect(repo.deleteSlotsBySchedule).not.toHaveBeenCalled();
  });

  it.each([
    ['updateSlotGroup', () => service.updateSlotGroup(7, 2), { kind: 'singingSlot', id: 7 }],
    ['createManualOverride', () => service.createManualOverride(5, { slotId: 7, originalMemberId: 1, replacementMemberId: 2 }), { kind: 'singingSlot', id: 7 }],
    ['deleteOverride', () => service.deleteOverride(9), { kind: 'singingOverride', id: 9 }],
    ['addSlotExtra', () => service.addSlotExtra(7, 3), { kind: 'singingSlot', id: 7 }],
    ['deleteSlotExtra', () => service.deleteSlotExtra(4), { kind: 'singingExtra', id: 4 }],
  ])('%s runs the hook around the write', async (_name, call, target) => {
    await call();
    expect(h.hooks.touching).toHaveBeenCalledWith(target);
    expect(h.after).toHaveBeenCalledTimes(1);
  });

  it('runs the roster hook for member changes', async () => {
    await service.addMember({ groupId: 2, memberId: 3, voiceType: 'lead', isFloating: false, serviceRestriction: null });
    await service.updateMember(11, { voiceType: 'lead', isFloating: true, serviceRestriction: 'Seara' });
    await service.removeMember(12);
    expect(h.hooks.rosterChanging.mock.calls).toEqual([[{ groupId: 2 }], [{ membershipId: 11 }], [{ membershipId: 12 }]]);
    expect(h.after).toHaveBeenCalledTimes(3);
  });

  it('runs the status and delete hooks', async () => {
    await service.updateScheduleStatus(5, 'published');
    expect(h.hooks.statusChanging).toHaveBeenCalledWith('singing', 5, 'published');
    await service.deleteSchedule(5);
    expect(h.hooks.deleting).toHaveBeenCalledWith('singing', 5);
    expect(h.after).toHaveBeenCalledTimes(2);
  });
});
