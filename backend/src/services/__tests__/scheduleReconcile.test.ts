import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { MyScheduleEntry } from '../mySchedules';
import { createReconciler, diffAssignments } from '../scheduleReconcile';

const e = (date: string, role = 'Predică', roleKey = role === 'Predică' ? 'rt:1' : 'rt:2'): MyScheduleEntry =>
  ({ date, service: 'Dimineata', kind: 'preaching', role, roleKey });

describe('diffAssignments', () => {
  it('reports a first publish as all added', () => {
    expect(diffAssignments(new Map([[7, [e('2026-12-06')]]]), new Map())).toEqual([{ memberId: 7, added: [e('2026-12-06')], removed: [] }]);
  });

  it('reports nothing when nothing changed', () => {
    expect(diffAssignments(new Map([[7, [e('2026-12-06')]]]), new Map([[7, [e('2026-12-06')]]]))).toEqual([]);
  });

  it('puts a move in one change with both sides', () => {
    expect(diffAssignments(new Map([[7, [e('2026-12-13')]]]), new Map([[7, [e('2026-12-06')]]])))
      .toEqual([{ memberId: 7, added: [e('2026-12-13')], removed: [e('2026-12-06')] }]);
  });

  it('tells a member who is no longer on the schedule', () => {
    expect(diffAssignments(new Map(), new Map([[7, [e('2026-12-06')]]]))).toEqual([{ memberId: 7, added: [], removed: [e('2026-12-06')] }]);
  });

  it('ignores a renamed role or group: same id, new name', () => {
    expect(diffAssignments(new Map([[7, [e('2026-12-06', 'Predică (duminică)', 'rt:1')]]]), new Map([[7, [e('2026-12-06', 'Predică', 'rt:1')]]]))).toEqual([]);
  });

  it('treats a changed role on the same date as a change', () => {
    expect(diffAssignments(new Map([[7, [e('2026-12-06', 'Îndemn')]]]), new Map([[7, [e('2026-12-06')]]])))
      .toEqual([{ memberId: 7, added: [e('2026-12-06', 'Îndemn')], removed: [e('2026-12-06')] }]);
  });
});

describe('reconciler', () => {
  function setup(current: Map<number, MyScheduleEntry[]>) {
    const told = new Map<number, MyScheduleEntry[]>();
    const repository = {
      currentAssignments: vi.fn(async () => { await new Promise(r => setTimeout(r, 5)); return current; }),
      toldAssignments: vi.fn(async () => new Map([...told].map(([k, v]) => [k, [...v]]))),
      recordChanges: vi.fn(async (_kind: string, _id: number, changes: { memberId: number; added: MyScheduleEntry[]; removed: MyScheduleEntry[] }[]) => {
        for (const c of changes) {
          const kept = (told.get(c.memberId) || []).filter(x => !c.removed.some(r => r.date === x.date && r.role === x.role));
          told.set(c.memberId, [...kept, ...c.added]);
        }
      }),
      forgetSchedule: vi.fn(async () => undefined),
    };
    const notifier = { send: vi.fn(async () => undefined) };
    const reconciler = createReconciler({ repository: repository as never, notifier, today: () => '2026-12-01', moduleOn: async () => true });
    return { repository, notifier, reconciler };
  }

  it('sends then records, marking first-time members on a publish', async () => {
    const { notifier, repository, reconciler } = setup(new Map([[7, [e('2026-12-06')]]]));
    await reconciler.reconcile('preaching', 3, { publish: true });
    expect(notifier.send).toHaveBeenCalledWith('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]));
    expect(repository.recordChanges).toHaveBeenCalledTimes(1);
  });

  it('treats someone newly added by an edit after publish as a change, not a first publish', async () => {
    const { notifier, reconciler } = setup(new Map([[7, [e('2026-12-06')]]]));
    await reconciler.reconcile('preaching', 3);
    expect(notifier.send).toHaveBeenCalledWith('preaching', expect.anything(), new Set());
  });

  it('serialises two reconciles of the same schedule so a date is announced once', async () => {
    const { notifier, reconciler } = setup(new Map([[7, [e('2026-12-06')]]]));
    reconciler.inBackground('preaching', 3);
    reconciler.inBackground('preaching', 3);
    await reconciler.idle();
    expect(notifier.send).toHaveBeenCalledTimes(1);
  });

  it('sends nothing while the module is off', async () => {
    const { notifier, repository } = setup(new Map([[7, [e('2026-12-06')]]]));
    const off = createReconciler({ repository: repository as never, notifier, today: () => '2026-12-01', moduleOn: async () => false });
    await off.reconcile('preaching', 3);
    expect(notifier.send).not.toHaveBeenCalled();
    expect(repository.recordChanges).not.toHaveBeenCalled();
  });

  it('on deletion tells everyone their future dates are gone and forgets the schedule', async () => {
    const { notifier, repository, reconciler } = setup(new Map());
    await repository.recordChanges('preaching', 3, [{ memberId: 7, added: [e('2026-12-06')], removed: [] }]);
    await reconciler.afterDelete('preaching', 3);
    expect(notifier.send).toHaveBeenCalledWith('preaching', [{ memberId: 7, added: [], removed: [e('2026-12-06')] }], new Set());
    expect(repository.forgetSchedule).toHaveBeenCalledWith('preaching', 3);
  });

  it('never rejects when sending fails in the background', async () => {
    const { notifier, reconciler } = setup(new Map([[7, [e('2026-12-06')]]]));
    notifier.send.mockRejectedValueOnce(new Error('smtp down'));
    reconciler.inBackground('preaching', 3);
    await expect(reconciler.idle()).resolves.toBeUndefined();
  });
});

it('keeps vocal part changes silent even with old notification keys', () => {
  const singing = (roleKey: string) => new Map([[7, [{ ...e('2027-01-03'), kind: 'singing' as const, roleKey }]]]);
  expect(diffAssignments(singing('team:voice'), singing('team:backup'))).toEqual([]);
  expect(diffAssignments(singing('team:organVoice'), singing('team:organLead'))).toEqual([]);
  expect(diffAssignments(singing('team:organ'), singing('team:lead'))).toHaveLength(1);
});
