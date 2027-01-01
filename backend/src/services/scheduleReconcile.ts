import { memberScheduleRole } from '../utils/memberSingingRole';
import { ModuleKey } from '../modules/modules';
import { Logger } from '../utils/logger';
import type { ScheduleNotificationRepository } from '../repositories/ScheduleNotificationRepository';
import { MyScheduleEntry } from './mySchedules';

/**
 * Works out who must hear about a schedule, by comparing who serves now with what each person was already told.
 * Publish, republish, edits and deletion all go through here, so a date is announced once and only to the people it concerns.
 */

export type ScheduleKind = 'preaching' | 'singing';

export type MemberChange = { memberId: number; added: MyScheduleEntry[]; removed: MyScheduleEntry[] };

export interface ScheduleChangeSender {
  /** firstPublishFor: on a publish run, members who had not been told anything about this schedule before; empty on edits. */
  send(kind: ScheduleKind, changes: MemberChange[], firstPublishFor: Set<number>): Promise<void>;
}

const MODULE_OF: Record<ScheduleKind, ModuleKey> = { preaching: 'schedules', singing: 'songs' };

const logger = new Logger('ScheduleReconcile');

const keyOf = (entry: MyScheduleEntry) => `${entry.date}|${entry.service}|${memberScheduleRole(entry).roleKey}`;

export function diffAssignments(current: Map<number, MyScheduleEntry[]>, told: Map<number, MyScheduleEntry[]>): MemberChange[] {
  const changes: MemberChange[] = [];
  for (const memberId of new Set([...current.keys(), ...told.keys()])) {
    const now = current.get(memberId) || [];
    const before = told.get(memberId) || [];
    const beforeKeys = new Set(before.map(keyOf));
    const nowKeys = new Set(now.map(keyOf));
    const added = now.filter(entry => !beforeKeys.has(keyOf(entry)));
    const removed = before.filter(entry => !nowKeys.has(keyOf(entry)));
    if (added.length > 0 || removed.length > 0) changes.push({ memberId, added, removed });
  }
  return changes;
}

type ReconcileRepository = Pick<ScheduleNotificationRepository, 'currentAssignments' | 'toldAssignments' | 'recordChanges' | 'forgetSchedule'>;

/** publish: this run is the schedule being published (first SMS go out at once); every other run is a change. */
export type ReconcileOptions = { publish?: boolean };

export type ReconcilerDeps = {
  repository: ReconcileRepository;
  notifier: ScheduleChangeSender;
  today: () => string;
  moduleOn: (key: ModuleKey) => Promise<boolean>;
};

export function createReconciler(deps: ReconcilerDeps) {
  // One chain per schedule: two quick edits never both announce the same date.
  const chains = new Map<string, Promise<void>>();

  async function tell(kind: ScheduleKind, scheduleId: number, current: Map<number, MyScheduleEntry[]>, publish: boolean): Promise<MemberChange[]> {
    const told = await deps.repository.toldAssignments(kind, scheduleId, deps.today());
    const changes = diffAssignments(current, told);
    if (changes.length === 0) return changes;
    const firstPublishFor = new Set(publish ? changes.filter(c => !told.has(c.memberId)).map(c => c.memberId) : []);
    await deps.notifier.send(kind, changes, firstPublishFor);
    return changes;
  }

  async function reconcile(kind: ScheduleKind, scheduleId: number, options: ReconcileOptions = {}): Promise<MemberChange[]> {
    if (!(await deps.moduleOn(MODULE_OF[kind]))) return [];
    const current = await deps.repository.currentAssignments(kind, scheduleId, deps.today());
    const changes = await tell(kind, scheduleId, current, options.publish === true);
    if (changes.length > 0) await deps.repository.recordChanges(kind, scheduleId, changes);
    return changes;
  }

  /** After a published schedule was deleted: everyone's future dates are gone. */
  async function afterDelete(kind: ScheduleKind, scheduleId: number): Promise<void> {
    try {
      if (await deps.moduleOn(MODULE_OF[kind])) await tell(kind, scheduleId, new Map(), false);
    } finally {
      await deps.repository.forgetSchedule(kind, scheduleId);
    }
  }

  function queue(kind: ScheduleKind, scheduleId: number, task: () => Promise<unknown>): void {
    const key = `${kind}:${scheduleId}`;
    const next = (chains.get(key) || Promise.resolve())
      .then(task)
      .then(() => undefined, error => logger.error(`Schedule notifications failed for ${key}`, error as Error));
    chains.set(key, next);
    void next.then(() => { if (chains.get(key) === next) chains.delete(key); });
  }

  return {
    reconcile,
    afterDelete,
    /** Runs in the background, after any earlier run for the same schedule; never fails the caller. */
    inBackground(kind: ScheduleKind, scheduleId: number, options: ReconcileOptions = {}): void {
      queue(kind, scheduleId, () => reconcile(kind, scheduleId, options));
    },
    afterDeleteInBackground(kind: ScheduleKind, scheduleId: number): void {
      queue(kind, scheduleId, () => afterDelete(kind, scheduleId));
    },
    /** Resolves when every queued run has finished (tests, shutdown). */
    async idle(): Promise<void> {
      while (chains.size > 0) await Promise.all([...chains.values()]);
    },
  };
}

export type ScheduleReconciler = ReturnType<typeof createReconciler>;
