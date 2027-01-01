import { db, inTransaction } from '../access/transaction';
import { MyScheduleEntry, SingingCandidateRow, toSingingEntries } from '../services/mySchedules';
import type { MemberChange, ScheduleKind } from '../services/scheduleReconcile';

type EntryRow = MyScheduleEntry & { member_id: number };

/** A row whose change may concern a published schedule. */
export type ScheduleTouch = { kind: 'preachingSlot' | 'singingSlot'; id: number };

const PUBLISHED_SCHEDULE_OF: Record<ScheduleTouch['kind'], string> = {
  preachingSlot: `SELECT s.id FROM schedule_slots x JOIN schedules s ON s.id = x.schedule_id WHERE x.id = $1 AND s.status = 'published'`,
  singingSlot: `SELECT s.id FROM singing_slots x JOIN singing_schedules s ON s.id = x.schedule_id WHERE x.id = $1 AND s.status = 'published'`,
};

function groupByMember(rows: EntryRow[]): Map<number, MyScheduleEntry[]> {
  const map = new Map<number, MyScheduleEntry[]>();
  for (const { member_id, ...entry } of rows) map.set(member_id, [...(map.get(member_id) || []), entry]);
  return map;
}

/** Who serves on a schedule now, and what each person was already told about it. */
export class ScheduleNotificationRepository {
  /** Future dates per member; empty when the schedule is not published (or gone). Active members only. */
  async currentAssignments(kind: ScheduleKind, scheduleId: number, fromDate: string): Promise<Map<number, MyScheduleEntry[]>> {
    return kind === 'preaching' ? this.currentPreaching(scheduleId, fromDate) : this.currentSinging(scheduleId, fromDate);
  }

  private async currentPreaching(scheduleId: number, fromDate: string): Promise<Map<number, MyScheduleEntry[]>> {
    const result = await db().query<EntryRow>(
      `SELECT ss.member_id, to_char(ss.slot_date, 'YYYY-MM-DD') AS date, ss.service_label AS service, 'preaching' AS kind, srt.name AS role, 'rt:' || srt.id AS "roleKey"
       FROM schedule_slots ss
       JOIN schedules s ON s.id = ss.schedule_id AND s.status = 'published'
       JOIN schedule_role_types srt ON srt.id = ss.role_type_id
       JOIN members m ON m.id = ss.member_id AND m.deleted = false AND m.member_status = 'active'
       WHERE ss.schedule_id = $1 AND ss.slot_date >= $2::date
       ORDER BY ss.slot_date, ss.service_label, ss.slot_order`,
      [scheduleId, fromDate]
    );
    return groupByMember(result.rows);
  }

  private async currentSinging(scheduleId: number, fromDate: string): Promise<Map<number, MyScheduleEntry[]>> {
    const result = await db().query<SingingCandidateRow & { member_id: number }>(
      `SELECT a.member_id, to_char(sl.slot_date,'YYYY-MM-DD') AS slot_date, sl.service_label, a.team_role
       FROM singing_slots sl JOIN singing_schedules s ON s.id=sl.schedule_id AND s.status='published'
       JOIN singing_assignments a ON a.slot_id=sl.id
       JOIN members m ON m.id=a.member_id AND NOT m.deleted AND m.member_status='active'
       WHERE sl.schedule_id=$1 AND sl.slot_date >= $2::date
       ORDER BY sl.slot_date, sl.service_label`,
      [scheduleId, fromDate]
    );
    const rowsByMember = new Map<number, SingingCandidateRow[]>();
    for (const row of result.rows) rowsByMember.set(row.member_id, [...(rowsByMember.get(row.member_id) || []), row]);
    const map = new Map<number, MyScheduleEntry[]>();
    for (const [memberId, rows] of rowsByMember) {
      const entries = toSingingEntries(rows);
      if (entries.length > 0) map.set(memberId, entries);
    }
    return map;
  }

  async toldAssignments(kind: ScheduleKind, scheduleId: number, fromDate: string): Promise<Map<number, MyScheduleEntry[]>> {
    const result = await db().query<EntryRow>(
      `SELECT member_id, to_char(slot_date, 'YYYY-MM-DD') AS date, service_label AS service, schedule_kind AS kind, role, role_key AS "roleKey"
       FROM schedule_notification_log
       WHERE schedule_kind = $1 AND schedule_id = $2 AND slot_date >= $3::date
       ORDER BY slot_date, service_label`,
      [kind, scheduleId, fromDate]
    );
    return groupByMember(result.rows);
  }

  async recordChanges(kind: ScheduleKind, scheduleId: number, changes: MemberChange[]): Promise<void> {
    const write = async (client: import('pg').PoolClient) => {
      for (const { memberId, added, removed } of changes) {
        for (const entry of removed) {
          await client.query(
            `DELETE FROM schedule_notification_log
             WHERE schedule_kind = $1 AND schedule_id = $2 AND member_id = $3 AND slot_date = $4::date AND service_label = $5 AND role_key = $6`,
            [kind, scheduleId, memberId, entry.date, entry.service, entry.roleKey]);
        }
        for (const entry of added) {
          await client.query(
            `INSERT INTO schedule_notification_log (schedule_kind, schedule_id, member_id, slot_date, service_label, role_key, role)
             VALUES ($1, $2, $3, $4::date, $5, $6, $7) ON CONFLICT DO NOTHING`,
            [kind, scheduleId, memberId, entry.date, entry.service, entry.roleKey, entry.role]);
        }
      }
    };
    const executor = db();
    if ('release' in executor) return write(executor);
    await inTransaction(write);
  }

  async forgetSchedule(kind: ScheduleKind, scheduleId: number): Promise<void> {
    await db().query('DELETE FROM schedule_notification_log WHERE schedule_kind = $1 AND schedule_id = $2', [kind, scheduleId]);
  }

  /** The published schedule a row belongs to, or null (draft, or no such row). */
  async publishedScheduleIdFor(target: ScheduleTouch): Promise<number | null> {
    return (await db().query<{ id: number }>(PUBLISHED_SCHEDULE_OF[target.kind], [target.id])).rows[0]?.id ?? null;
  }

  async scheduleStatus(kind: ScheduleKind, scheduleId: number): Promise<string | null> {
    const table = kind === 'preaching' ? 'schedules' : 'singing_schedules';
    return (await db().query<{ status: string }>(`SELECT status FROM ${table} WHERE id = $1`, [scheduleId])).rows[0]?.status ?? null;
  }
}
