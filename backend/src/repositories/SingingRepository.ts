import { db } from '../access/transaction';
import type { TeamPlan, Role } from '../utils/singingTeams';

export interface Singer {
  member_id: number;
  member_name: string;
  lead: boolean;
  backup: boolean;
  organ: boolean;
  service_restriction: string | null;
}

export interface SingingSchedule {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  config: { teamPlan?: TeamPlan };
  status: string;
  updated_at: Date;
}

export interface SingingSlot {
  id: number;
  slot_date: string;
  service_label: string;
}

export interface Assignment {
  slot_id: number;
  member_id: number;
  member_name: string;
  team_role: Role;
  position: number | null;
}

const dates = "to_char(s.start_date, 'YYYY-MM-DD') AS start_date, to_char(s.end_date, 'YYYY-MM-DD') AS end_date";

export class SingingRepository {
  async singers() {
    return (await db().query<Singer & { gender: 'M' | 'F' }>(
      `SELECT s.*, m.gender, m.full_name AS member_name FROM singers s JOIN members m ON m.id=s.member_id
       WHERE NOT m.deleted ORDER BY m.full_name, m.id`)).rows;
  }

  async upsert(s: Singer) {
    return (await db().query(
      `INSERT INTO singers(member_id, lead, backup, organ, service_restriction)
       SELECT id, $2, $3, $4, $5 FROM members WHERE id=$1 AND NOT deleted
       ON CONFLICT(member_id) DO UPDATE SET lead=$2, backup=$3, organ=$4, service_restriction=$5`,
      [s.member_id, s.lead, s.backup, s.organ, s.service_restriction])).rowCount;
  }

  async remove(id: number) {
    await db().query('DELETE FROM singers WHERE member_id=$1', [id]);
  }

  async findAllSchedules() {
    return (await db().query<SingingSchedule>(
      `SELECT s.*, ${dates}, COALESCE(m.full_name, u.email) AS created_by_name
       FROM singing_schedules s LEFT JOIN users u ON s.created_by=u.id
       LEFT JOIN members m ON u.member_id=m.id ORDER BY s.created_at DESC`)).rows;
  }

  async findScheduleById(id: number) {
    const schedule = (await db().query<SingingSchedule>(
      `SELECT s.*, ${dates} FROM singing_schedules s WHERE id=$1`, [id])).rows[0];
    if (!schedule) return null;
    const slots = (await db().query<SingingSlot>(
      `SELECT id, to_char(slot_date,'YYYY-MM-DD') AS slot_date, service_label
       FROM singing_slots WHERE schedule_id=$1 ORDER BY slot_date, service_label`, [id])).rows;
    const assignments = (await db().query<Assignment>(
      `SELECT a.slot_id, a.member_id, a.team_role, a.position, m.full_name AS member_name
       FROM singing_assignments a JOIN members m ON a.member_id=m.id
       JOIN singing_slots sl ON sl.id=a.slot_id WHERE sl.schedule_id=$1 ORDER BY a.id`, [id])).rows;
    return { ...schedule, slots, assignments };
  }

  async createSchedule(title: string, plan: TeamPlan, userId: number) {
    return (await db().query<{ id: number }>(
      `INSERT INTO singing_schedules(title,start_date,end_date,config,created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`, [title, plan.start, plan.end, { teamPlan: plan }, userId])).rows[0];
  }

  async updateScheduleStatus(id: number, status: string) {
    await db().query('UPDATE singing_schedules SET status=$2,updated_at=now() WHERE id=$1', [id, status]);
  }

  async deleteSchedule(id: number) {
    await db().query('DELETE FROM singing_schedules WHERE id=$1', [id]);
  }

  async deleteSlotsBySchedule(id: number) {
    await db().query('DELETE FROM singing_slots WHERE schedule_id=$1', [id]);
  }
}
