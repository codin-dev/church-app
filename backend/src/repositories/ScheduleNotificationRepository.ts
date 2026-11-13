import { pool } from '../config/database';
import { MyScheduleEntry, SingingCandidateRow, toSingingEntries } from '../services/mySchedules';
import type { MemberChange, ScheduleKind } from '../services/scheduleReconcile';

type EntryRow = MyScheduleEntry & { member_id: number };

/** A row whose change may concern a published schedule. */
export type ScheduleTouch = { kind: 'preachingSlot' | 'singingSlot' | 'singingOverride' | 'singingExtra'; id: number };

const PUBLISHED_SCHEDULE_OF: Record<ScheduleTouch['kind'], string> = {
  preachingSlot: `SELECT s.id FROM schedule_slots x JOIN schedules s ON s.id = x.schedule_id WHERE x.id = $1 AND s.status = 'published'`,
  singingSlot: `SELECT s.id FROM singing_group_slots x JOIN singing_group_schedules s ON s.id = x.schedule_id WHERE x.id = $1 AND s.status = 'published'`,
  singingOverride: `SELECT s.id FROM singing_group_slot_overrides o JOIN singing_group_slots x ON x.id = o.slot_id
                    JOIN singing_group_schedules s ON s.id = x.schedule_id WHERE o.id = $1 AND s.status = 'published'`,
  singingExtra: `SELECT s.id FROM singing_group_slot_extras e JOIN singing_group_slots x ON x.id = e.slot_id
                 JOIN singing_group_schedules s ON s.id = x.schedule_id WHERE e.id = $1 AND s.status = 'published'`,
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
    const result = await pool.query<EntryRow>(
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
    const result = await pool.query<SingingCandidateRow & { member_id: number }>(
      `WITH future AS (
         SELECT sl.id, sl.slot_date, sl.service_label, sl.singing_group_id, g.name AS group_name
         FROM singing_group_slots sl
         JOIN singing_group_schedules s ON s.id = sl.schedule_id AND s.status = 'published'
         JOIN singing_groups g ON g.id = sl.singing_group_id
         WHERE sl.schedule_id = $1 AND sl.slot_date >= $2::date
       ), candidates AS (
         SELECT gm.member_id, f.id AS slot_id, f.slot_date, f.singing_group_id AS group_id, f.service_label, f.group_name, 'group' AS via,
                COALESCE(gm.is_floating, false) AS is_floating, gm.service_restriction,
                EXISTS (SELECT 1 FROM singing_group_slot_overrides o WHERE o.slot_id = f.id AND o.original_member_id = gm.member_id) AS overridden
         FROM future f JOIN singing_group_members gm ON gm.singing_group_id = f.singing_group_id
         UNION ALL
         SELECT o.replacement_member_id, f.id, f.slot_date, f.singing_group_id, f.service_label, f.group_name, 'replacement', false, NULL, false
         FROM future f JOIN singing_group_slot_overrides o ON o.slot_id = f.id AND o.replacement_member_id IS NOT NULL
         UNION ALL
         SELECT e.member_id, f.id, f.slot_date, f.singing_group_id, f.service_label, f.group_name, 'extra', false, NULL, false
         FROM future f JOIN singing_group_slot_extras e ON e.slot_id = f.id
       )
       SELECT c.member_id, c.slot_id, to_char(c.slot_date, 'YYYY-MM-DD') AS slot_date, c.group_id, c.service_label, c.group_name,
              c.via, c.is_floating, c.service_restriction, c.overridden
       FROM candidates c
       JOIN members m ON m.id = c.member_id AND m.deleted = false AND m.member_status = 'active'
       ORDER BY c.slot_date, c.service_label`,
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
    const result = await pool.query<EntryRow>(
      `SELECT member_id, to_char(slot_date, 'YYYY-MM-DD') AS date, service_label AS service, schedule_kind AS kind, role, role_key AS "roleKey"
       FROM schedule_notification_log
       WHERE schedule_kind = $1 AND schedule_id = $2 AND slot_date >= $3::date
       ORDER BY slot_date, service_label`,
      [kind, scheduleId, fromDate]
    );
    return groupByMember(result.rows);
  }

  async recordChanges(kind: ScheduleKind, scheduleId: number, changes: MemberChange[]): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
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
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async forgetSchedule(kind: ScheduleKind, scheduleId: number): Promise<void> {
    await pool.query('DELETE FROM schedule_notification_log WHERE schedule_kind = $1 AND schedule_id = $2', [kind, scheduleId]);
  }

  /** The published schedule a row belongs to, or null (draft, or no such row). */
  async publishedScheduleIdFor(target: ScheduleTouch): Promise<number | null> {
    return (await pool.query<{ id: number }>(PUBLISHED_SCHEDULE_OF[target.kind], [target.id])).rows[0]?.id ?? null;
  }

  async scheduleStatus(kind: ScheduleKind, scheduleId: number): Promise<string | null> {
    const table = kind === 'preaching' ? 'schedules' : 'singing_group_schedules';
    return (await pool.query<{ status: string }>(`SELECT status FROM ${table} WHERE id = $1`, [scheduleId])).rows[0]?.status ?? null;
  }

  async groupIdOfMembership(membershipId: number): Promise<number | null> {
    return (await pool.query<{ group_id: number }>(
      'SELECT singing_group_id AS group_id FROM singing_group_members WHERE id = $1', [membershipId])).rows[0]?.group_id ?? null;
  }

  /** Published singing schedules with future slots of this group (a roster change concerns them). */
  async publishedSingingScheduleIdsWithGroup(groupId: number, fromDate: string): Promise<number[]> {
    const result = await pool.query<{ id: number }>(
      `SELECT DISTINCT s.id FROM singing_group_schedules s
       JOIN singing_group_slots sl ON sl.schedule_id = s.id
       WHERE s.status = 'published' AND sl.singing_group_id = $1 AND sl.slot_date >= $2::date
       ORDER BY s.id`,
      [groupId, fromDate]
    );
    return result.rows.map(row => row.id);
  }
}
