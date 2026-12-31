import { ScheduleNotificationRepository, ScheduleTouch } from '../repositories/ScheduleNotificationRepository';
import { inTransaction } from '../access/transaction';
import { localNow } from './agendaDates';
import { scheduleReconciler } from './scheduleNotifier';
import type { ScheduleKind, ScheduleReconciler } from './scheduleReconcile';

/**
 * What the schedule services call around a write. Each `...ing` call looks up what it needs *before* the write
 * (a deleted row cannot be looked up after) and returns a function to call *after* the write succeeded.
 */

// A roster edit can affect multiple schedules. Serialize these short writes across replicas.
export function scheduleWrite<T>(work: () => Promise<T>) {
  return inTransaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(19113, 1)');
    return work();
  });
}

const NOTHING = async () => {};

type Lookup = Pick<ScheduleNotificationRepository,
  'publishedScheduleIdFor' | 'scheduleStatus' | 'groupIdOfMembership' | 'publishedSingingScheduleIdsWithGroup'>;

export type ScheduleChangeHooks = ReturnType<typeof createScheduleChangeHooks>;

export function createScheduleChangeHooks(deps: {
  lookup: Lookup;
  reconciler: Pick<ScheduleReconciler, 'reconcile' | 'afterDelete'>;
  today: () => string;
}) {
  const KIND_OF: Record<ScheduleTouch['kind'], ScheduleKind> = {
    preachingSlot: 'preaching', singingSlot: 'singing', singingOverride: 'singing', singingExtra: 'singing',
  };

  return {
    async touching(target: ScheduleTouch) {
      const scheduleId = await deps.lookup.publishedScheduleIdFor(target);
      return scheduleId === null ? NOTHING : () => deps.reconciler.reconcile(KIND_OF[target.kind], scheduleId);
    },

    published(kind: ScheduleKind, scheduleId: number) {
      return deps.reconciler.reconcile(kind, scheduleId, { publish: true });
    },

    async statusChanging(kind: ScheduleKind, scheduleId: number, status: string) {
      if (status !== 'published') return NOTHING;
      const before = await deps.lookup.scheduleStatus(kind, scheduleId);
      return before === 'published' ? NOTHING : () => deps.reconciler.reconcile(kind, scheduleId, { publish: true });
    },

    async deleting(kind: ScheduleKind, scheduleId: number) {
      const before = await deps.lookup.scheduleStatus(kind, scheduleId);
      return before === 'published' ? () => deps.reconciler.afterDelete(kind, scheduleId) : NOTHING;
    },

    async rosterChanging(target: { groupId: number } | { membershipId: number }) {
      const groupId = 'groupId' in target ? target.groupId : await deps.lookup.groupIdOfMembership(target.membershipId);
      if (groupId === null) return NOTHING;
      const scheduleIds = await deps.lookup.publishedSingingScheduleIdsWithGroup(groupId, deps.today());
      return async () => {
        for (const id of scheduleIds) await deps.reconciler.reconcile('singing', id);
      };
    },
  };
}

/** The wired hooks the schedule services use by default. */
export const scheduleChangeHooks = createScheduleChangeHooks({
  lookup: new ScheduleNotificationRepository(),
  reconciler: scheduleReconciler,
  today: () => localNow().date,
});
