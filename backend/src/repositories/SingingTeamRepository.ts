import { db } from '../access/transaction';
import type { Team, TeamPlan } from '../utils/singingTeams';
import { ValidationError } from '../utils/errors';

export class SingingTeamRepository {
  async lockDraft(id: number, version: string) {
    const result = await db().query(
      `UPDATE singing_schedules SET updated_at = clock_timestamp()
       WHERE id = $1 AND status = 'draft' AND config ? 'teamPlan'
         AND date_trunc('milliseconds', updated_at) = $2::timestamptz RETURNING config`, [id, version]);
    if (!result.rowCount) throw new ValidationError('Ciorna s-a schimbat. Reîncarcă pagina.');
    return result.rows[0].config.teamPlan;
  }

  // Called within the transaction that locked this draft and checked its version.
  async updatePlan(id: number, title: string, plan: TeamPlan) {
    await db().query(
      `UPDATE singing_schedules SET title=$2, start_date=$3, end_date=$4,
         config=jsonb_set(config, '{teamPlan}', $5::jsonb) WHERE id=$1`,
      [id, title, plan.start, plan.end, plan]);
  }

  async insertTeams(scheduleId: number, teams: Team[]) {
    await db().query(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($2::jsonb) AS t(date date, service text, seats jsonb)
       ), inserted AS (
         INSERT INTO singing_slots (schedule_id, slot_date, service_label)
         SELECT $1, date, service FROM input RETURNING id, slot_date, service_label
       )
       INSERT INTO singing_assignments (slot_id, member_id, team_role, position)
       SELECT i.id, seat.member, seat.role, seat.position FROM inserted i
       JOIN input t ON i.slot_date = t.date AND i.service_label = t.service
       CROSS JOIN LATERAL jsonb_to_recordset(t.seats) AS seat(member int, role text, position int)
       WHERE seat.member IS NOT NULL`,
      [scheduleId, JSON.stringify(teams.map(({ date, service, seats }) => ({
        date, service, seats: seats.map(({ member, role }, position) => ({ member, role, position })),
      })))]);
  }
}
