import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { createScheduleChangeHooks } from '../scheduleChangeHooks';

function setup() {
  const lookup = {
    publishedScheduleIdFor: vi.fn(async () => 5 as number | null),
    scheduleStatus: vi.fn(async () => 'published' as string | null),
    groupIdOfMembership: vi.fn(async () => 2 as number | null),
    publishedSingingScheduleIdsWithGroup: vi.fn(async () => [5, 6]),
  };
  const reconciler = { inBackground: vi.fn(), afterDeleteInBackground: vi.fn() };
  const hooks = createScheduleChangeHooks({ lookup: lookup as never, reconciler: reconciler as never, today: () => '2026-12-01' });
  return { lookup, reconciler, hooks };
}

describe('scheduleChangeHooks', () => {
  it('reconciles a published schedule after the write, not before', async () => {
    const { reconciler, hooks } = setup();
    const after = await hooks.touching({ kind: 'singingOverride', id: 9 });
    expect(reconciler.inBackground).not.toHaveBeenCalled();
    after();
    expect(reconciler.inBackground).toHaveBeenCalledWith('singing', 5);
  });

  it('does nothing for a draft schedule', async () => {
    const { lookup, reconciler, hooks } = setup();
    lookup.publishedScheduleIdFor.mockResolvedValue(null);
    (await hooks.touching({ kind: 'preachingSlot', id: 1 }))();
    expect(reconciler.inBackground).not.toHaveBeenCalled();
  });

  it('tells about a deleted schedule only when it was published', async () => {
    const { lookup, reconciler, hooks } = setup();
    (await hooks.deleting('preaching', 3))();
    expect(reconciler.afterDeleteInBackground).toHaveBeenCalledWith('preaching', 3);
    lookup.scheduleStatus.mockResolvedValue('draft');
    reconciler.afterDeleteInBackground.mockClear();
    (await hooks.deleting('preaching', 4))();
    expect(reconciler.afterDeleteInBackground).not.toHaveBeenCalled();
  });

  it('reconciles every published schedule that uses a group whose roster changed', async () => {
    const { lookup, reconciler, hooks } = setup();
    (await hooks.rosterChanging({ membershipId: 11 }))();
    expect(lookup.groupIdOfMembership).toHaveBeenCalledWith(11);
    expect(lookup.publishedSingingScheduleIdsWithGroup).toHaveBeenCalledWith(2, '2026-12-01');
    expect(reconciler.inBackground.mock.calls).toEqual([['singing', 5], ['singing', 6]]);
  });

  it('published queues a reconcile', () => {
    const { reconciler, hooks } = setup();
    hooks.published('preaching', 3);
    expect(reconciler.inBackground).toHaveBeenCalledWith('preaching', 3, { publish: true });
  });

  it('announces a schedule only when it really became published', async () => {
    const { lookup, reconciler, hooks } = setup();
    lookup.scheduleStatus.mockResolvedValue('published');
    (await hooks.statusChanging('singing', 5, 'published'))();
    expect(reconciler.inBackground).not.toHaveBeenCalled();
    lookup.scheduleStatus.mockResolvedValue('draft');
    (await hooks.statusChanging('singing', 5, 'published'))();
    (await hooks.statusChanging('singing', 5, 'draft'))();
    expect(reconciler.inBackground.mock.calls).toEqual([['singing', 5, { publish: true }]]);
  });
});
