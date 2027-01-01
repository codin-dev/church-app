import { pool } from '../config/database';
import type { MyScheduleEntry, SingingCandidateRow } from '../services/mySchedules';

/** Reads one member's own dates from published schedules. Never returns other people's data. */
export class MySchedulesRepository {
  async memberIdForUser(userId: number): Promise<number | null> {
    const result = await pool.query<{ member_id: number | null }>('SELECT member_id FROM users WHERE id = $1', [userId]);
    return result.rows[0]?.member_id ?? null;
  }

  /** Dates from `fromDate` on; with `beforeDate`, only those before it. */
  async preachingEntries(memberId: number, fromDate: string, beforeDate: string | null = null): Promise<MyScheduleEntry[]> {
    const result = await pool.query<MyScheduleEntry>(
      `SELECT to_char(ss.slot_date, 'YYYY-MM-DD') AS date, ss.service_label AS service, 'preaching' AS kind, srt.name AS role, 'rt:' || srt.id AS "roleKey"
       FROM schedule_slots ss
       JOIN schedules s ON s.id = ss.schedule_id AND s.status = 'published'
       JOIN schedule_role_types srt ON srt.id = ss.role_type_id
       WHERE ss.member_id = $1 AND ss.slot_date >= $2::date AND ($3::date IS NULL OR ss.slot_date < $3::date)
       ORDER BY ss.slot_date, ss.service_label, ss.slot_order`,
      [memberId, fromDate, beforeDate]
    );
    return result.rows;
  }

  async singingCandidates(memberId: number, fromDate: string, beforeDate: string | null = null): Promise<SingingCandidateRow[]> {
    const result = await pool.query<SingingCandidateRow>(
      `SELECT a.member_id, to_char(sl.slot_date,'YYYY-MM-DD') AS slot_date, sl.service_label, a.team_role
       FROM singing_slots sl JOIN singing_schedules s ON s.id=sl.schedule_id AND s.status='published'
       JOIN singing_assignments a ON a.slot_id=sl.id
       WHERE a.member_id=$1 AND sl.slot_date >= $2::date AND ($3::date IS NULL OR sl.slot_date < $3::date)
       ORDER BY sl.slot_date, sl.service_label`,
      [memberId, fromDate, beforeDate]
    );
    return result.rows;
  }

  /**
   * Whether the member was ever in a published schedule before `beforeDate` (only the kinds asked for).
   * Used only to decide whether the home page card shows, based on saved assignments.
   */
  async servedBefore(memberId: number, beforeDate: string, kinds: { preaching: boolean; singing: boolean }): Promise<boolean> {
    const result = await pool.query<{ served: boolean }>(
      `SELECT (
         ($3::boolean AND EXISTS (
           SELECT 1 FROM schedule_slots ss JOIN schedules s ON s.id = ss.schedule_id AND s.status = 'published'
           WHERE ss.member_id = $1 AND ss.slot_date < $2::date))
         OR ($4::boolean AND EXISTS (
           SELECT 1 FROM singing_slots sl JOIN singing_schedules s ON s.id = sl.schedule_id AND s.status = 'published'
           JOIN singing_assignments a ON a.slot_id=sl.id
           WHERE sl.slot_date < $2::date AND a.member_id=$1))
       ) AS served`,
      [memberId, beforeDate, kinds.preaching, kinds.singing]
    );
    return result.rows[0]?.served === true;
  }
}
