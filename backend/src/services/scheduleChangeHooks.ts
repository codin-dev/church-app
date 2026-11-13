import { ScheduleNotificationRepository, ScheduleTouch } from '../repositories/ScheduleNotificationRepository';
import { Logger } from '../utils/logger';
import { localNow } from './agendaDates';
import { scheduleReconciler } from './scheduleNotifier';
import type { ScheduleKind, ScheduleReconciler } from './scheduleReconcile';

/**
 * What the schedule services call around a write. Each `...ing` call looks up what it needs *before* the write
 * (a deleted row cannot be looked up after) and returns a function to call *after* the write succeeded.
 */

const logger = new Logger('ScheduleChangeHooks');
const NOTHING = () => {};

type Lookup = Pick<ScheduleNotificationRepository,
  'publishedScheduleIdFor' | 'scheduleStatus' | 'groupIdOfMembership' | 'publishedSingingScheduleIdsWithGroup'>;

export type ScheduleChangeHooks = ReturnType<typeof createScheduleChangeHooks>;

export function createScheduleChangeHooks(deps: {
  lookup: Lookup;
  reconciler: Pick<ScheduleReconciler, 'inBackground' | 'afterDeleteInBackground'>;
  today: () => string;
}) {
  const KIND_OF: Record<ScheduleTouch['kind'], ScheduleKind> = {
    preachingSlot: 'preaching', singingSlot: 'singing', singingOverride: 'singing', singingExtra: 'singing',
  };

  // A failed lookup must never block the edit itself.
  async function guarded(name: string, prepare: () => Promise<() => void>): Promise<() => void> {
    try {
      return await prepare();
    } catch (error) {
      logger.error(`Schedule notification lookup failed: ${name}`, error as Error);
      return NOTHING;
    }
  }

  return {
    touching(target: ScheduleTouch): Promise<() => void> {
      return guarded(target.kind, async () => {
        const scheduleId = await deps.lookup.publishedScheduleIdFor(target);
        return scheduleId === null ? NOTHING : () => deps.reconciler.inBackground(KIND_OF[target.kind], scheduleId);
      });
    },

    published(kind: ScheduleKind, scheduleId: number): void {
      deps.reconciler.inBackground(kind, scheduleId, { publish: true });
    },

    statusChanging(kind: ScheduleKind, scheduleId: number, status: string): Promise<() => void> {
      return guarded('status', async () => {
        if (status !== 'published') return NOTHING;
        const before = await deps.lookup.scheduleStatus(kind, scheduleId);
        return before === 'published' ? NOTHING : () => deps.reconciler.inBackground(kind, scheduleId, { publish: true });
      });
    },

    deleting(kind: ScheduleKind, scheduleId: number): Promise<() => void> {
      return guarded('delete', async () => {
        const before = await deps.lookup.scheduleStatus(kind, scheduleId);
        return before === 'published' ? () => deps.reconciler.afterDeleteInBackground(kind, scheduleId) : NOTHING;
      });
    },

    rosterChanging(target: { groupId: number } | { membershipId: number }): Promise<() => void> {
      return guarded('roster', async () => {
        const groupId = 'groupId' in target ? target.groupId : await deps.lookup.groupIdOfMembership(target.membershipId);
        if (groupId === null) return NOTHING;
        const scheduleIds = await deps.lookup.publishedSingingScheduleIdsWithGroup(groupId, deps.today());
        return () => scheduleIds.forEach(id => deps.reconciler.inBackground('singing', id));
      });
    },
  };
}

/** The wired hooks the schedule services use by default. */
export const scheduleChangeHooks = createScheduleChangeHooks({
  lookup: new ScheduleNotificationRepository(),
  reconciler: scheduleReconciler,
  today: () => localNow().date,
});
