import { db } from '../access/transaction';
import type { Approver } from './ApprovalAlertRepository';

export type ScheduleKind = 'singing' | 'preaching';
export const coordinatorPermission = (kind: ScheduleKind) => kind === 'singing' ? 'manage_singing' : 'manage_schedules';
export type PersonalAbsence = { id: number; start: string; end: string };
export type AvailabilityConflict = { kind: ScheduleKind; scheduleId: number; date: string; service: string };
export type Coordinator = { id: number; name: string };
type Candidate = Coordinator & Approver & { memberId: number };

export class PersonalAvailabilityRepository {
  async member(userId: number): Promise<{ id: number; name: string } | undefined> {
    return (await db().query(
      `SELECT m.id, m.full_name AS name FROM users u JOIN members m ON m.id=u.member_id
       WHERE u.id=$1 AND u.is_active AND u.approval_status='approved' AND NOT m.deleted AND m.member_status='active'`, [userId])).rows[0];
  }

  async list(memberId: number, today: string): Promise<PersonalAbsence[]> {
    return (await db().query(
      `SELECT id, start_date::text AS start, end_date::text AS end FROM personal_unavailabilities
       WHERE member_id=$1 AND end_date >= $2::date ORDER BY start_date, end_date, id`, [memberId, today])).rows;
  }

  async add(memberId: number, userId: number, start: string, end: string) {
    await db().query(
      `INSERT INTO personal_unavailabilities(member_id,created_by,start_date,end_date)
       VALUES ($1,$2,$3,$4) ON CONFLICT (member_id,start_date,end_date) DO NOTHING`, [memberId, userId, start, end]);
  }

  async remove(memberId: number, id: number) {
    return (await db().query('DELETE FROM personal_unavailabilities WHERE member_id=$1 AND id=$2', [memberId,id])).rowCount !== 0;
  }

  // Only actual saved assignments, not everyone in a schedule's candidate pool.
  // Exclude dates already covered by a personal absence to avoid repeated alerts.
  async conflicts(memberId: number, start: string, end: string, kinds: ScheduleKind[]): Promise<AvailabilityConflict[]> {
    return (await db().query(
      `WITH assignments AS (
         SELECT 'preaching' AS kind, s.id AS schedule_id, sl.slot_date, sl.service_label
         FROM schedule_slots sl JOIN schedules s ON s.id=sl.schedule_id
         WHERE sl.member_id=$1 AND s.status IN ('draft','approved','published')
         UNION
         SELECT 'singing', s.id, sl.slot_date, sl.service_label
         FROM singing_assignments a JOIN singing_slots sl ON sl.id=a.slot_id
         JOIN singing_schedules s ON s.id=sl.schedule_id
         WHERE a.member_id=$1 AND s.status IN ('draft','approved','published')
       )
       SELECT kind, schedule_id AS "scheduleId", slot_date::text AS date, service_label AS service
       FROM assignments a WHERE kind=ANY($4::text[]) AND slot_date BETWEEN $2::date AND $3::date
         AND NOT EXISTS (SELECT 1 FROM personal_unavailabilities p WHERE p.member_id=$1
           AND a.slot_date BETWEEN p.start_date AND p.end_date)
       ORDER BY kind, schedule_id, slot_date, service_label`, [memberId,start,end,kinds])).rows;
  }

  async candidates(kind: ScheduleKind): Promise<Candidate[]> {
    return (await db().query(
      `SELECT u.id, m.id AS "memberId", m.full_name AS name, u.notify_push AS push,
         CASE WHEN u.notify_email THEN u.email END AS email,
         CASE WHEN u.notify_sms THEN m.phone_number END AS phone
       FROM users u JOIN members m ON m.id=u.member_id
       WHERE u.is_active AND u.approval_status='approved' AND NOT m.deleted AND m.member_status='active'
         AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id
           LEFT JOIN role_permissions rp ON rp.role_id=r.id LEFT JOIN permissions p ON p.id=rp.permission_id
           WHERE ur.user_id=u.id AND (r.name='admin' OR p.name=$1))
       ORDER BY m.full_name,u.id`, [coordinatorPermission(kind)])).rows;
  }

  async coordinatorId(kind: ScheduleKind): Promise<number | null> {
    return (await db().query('SELECT user_id FROM schedule_coordinators WHERE kind=$1', [kind])).rows[0]?.user_id ?? null;
  }

  async setCoordinator(kind: ScheduleKind, id: number | null) {
    if (id === null) await db().query('DELETE FROM schedule_coordinators WHERE kind=$1', [kind]);
    else await db().query(
      'INSERT INTO schedule_coordinators(kind,user_id) VALUES ($1,$2) ON CONFLICT(kind) DO UPDATE SET user_id=$2', [kind,id]);
  }
}
