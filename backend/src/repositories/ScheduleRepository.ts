import { db } from '../access/transaction';

export interface Schedule {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  config: Record<string, unknown>;
  status: string;
  created_by: number;
  created_at: Date;
  updated_at: Date;
}

export interface ScheduleSlot {
  id: number;
  schedule_id: number;
  slot_date: string;
  service_label: string;
  role_type_id: number;
  member_id: number | null;
  slot_order: number;
  created_at: Date;
  member_name: string | null;
  role_type_name: string;
}

export interface ScheduleListItem extends Schedule {
  created_by_name: string;
}

export interface MemberUnavailability {
  id: number;
  member_id: number;
  unavailable_date: string;
  service_label: string | null;
  reason: string | null;
  created_by: number;
  created_at: Date;
  personal?: boolean;
}

export interface UnavailabilityWithName extends MemberUnavailability {
  member_name: string;
}

export interface ScheduleRoleType {
  id: number;
  name: string;
  ministry_role_id: number;
  default_count: number;
  sort_order: number;
  created_at: Date;
  ministry_role_name: string;
}

// Personal periods are expanded only inside the requested scheduling window.
const availabilityRows = `WITH availability AS (
  SELECT id, member_id, unavailable_date, service_label, reason, created_by, created_at, false AS personal
  FROM member_unavailabilities WHERE member_id=ANY($1::int[]) AND unavailable_date BETWEEN $2::date AND $3::date
  UNION ALL
  SELECT p.id, p.member_id, d.day::date, NULL, NULL, p.created_by, p.created_at, true
  FROM personal_unavailabilities p
  CROSS JOIN LATERAL generate_series(greatest(p.start_date,$2::date)::timestamp,
    least(p.end_date,$3::date)::timestamp, interval '1 day') AS d(day)
  WHERE p.member_id=ANY($1::int[]) AND p.start_date <= $3::date AND p.end_date >= $2::date
)`;

export class ScheduleRepository {
  async findAll(): Promise<ScheduleListItem[]> {
    const result = await db().query(
      `SELECT s.*, s.start_date::text AS start_date, s.end_date::text AS end_date,
              COALESCE(m.full_name, u.email, 'Unknown') as created_by_name
       FROM schedules s
       LEFT JOIN users u ON s.created_by = u.id
       LEFT JOIN members m ON u.member_id = m.id
       ORDER BY s.created_at DESC`
    );
    return result.rows;
  }

  async findByDate(date: string): Promise<{ id: number; title: string } | null> {
    const result = await db().query(
      `SELECT id, title FROM schedules
       WHERE start_date <= $1 AND end_date >= $1
       ORDER BY created_at DESC LIMIT 1`,
      [date]
    );
    return result.rows[0] || null;
  }

  async findById(id: number): Promise<(Schedule & { slots: ScheduleSlot[] }) | null> {
    const scheduleResult = await db().query(
      'SELECT *, start_date::text AS start_date, end_date::text AS end_date FROM schedules WHERE id = $1',
      [id]
    );

    if (scheduleResult.rows.length === 0) {
      return null;
    }

    const schedule = scheduleResult.rows[0];

    const slotsResult = await db().query(
      `SELECT ss.*, ss.slot_date::text AS slot_date,
              m.full_name as member_name,
              srt.name as role_type_name
       FROM schedule_slots ss
       LEFT JOIN members m ON ss.member_id = m.id
       JOIN schedule_role_types srt ON ss.role_type_id = srt.id
       WHERE ss.schedule_id = $1
       ORDER BY ss.slot_date ASC, ss.service_label, ss.slot_order`,
      [id]
    );

    return {
      ...schedule,
      slots: slotsResult.rows,
    };
  }

  async create(data: {
    title: string;
    start_date: string;
    end_date: string;
    config: Record<string, unknown>;
    created_by: number;
  }): Promise<Schedule> {
    const result = await db().query(
      `INSERT INTO schedules (title, start_date, end_date, config, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [data.title, data.start_date, data.end_date, JSON.stringify(data.config), data.created_by]
    );
    return result.rows[0];
  }

  async updateConfig(id: number, config: Record<string, unknown>): Promise<void> {
    const result = await db().query(
      `UPDATE schedules SET config = $1, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(config), id]
    );
    if (result.rowCount === 0) {
      throw new Error('Schedule not found');
    }
  }

  /** Publishes a schedule; true only for the call that actually moved it to published. */
  async publish(id: number): Promise<boolean> {
    const result = await db().query(
      `UPDATE schedules SET status = 'published', updated_at = NOW()
       WHERE id = $1 AND status IS DISTINCT FROM 'published'`,
      [id]
    );
    if (result.rowCount) return true;
    const exists = await db().query('SELECT 1 FROM schedules WHERE id = $1', [id]);
    if (exists.rowCount === 0) {
      throw new Error('Schedule not found');
    }
    return false;
  }

  /** Assigned slots of a schedule, dates as YYYY-MM-DD, for telling each member when they serve. */
  async findAssignments(id: number): Promise<{ member_id: number; slot_date: string; service_label: string; role_type_name: string }[]> {
    const result = await db().query(
      `SELECT ss.member_id, to_char(ss.slot_date, 'YYYY-MM-DD') AS slot_date, ss.service_label,
              srt.name AS role_type_name
       FROM schedule_slots ss
       JOIN schedule_role_types srt ON ss.role_type_id = srt.id
       JOIN members m ON m.id = ss.member_id AND m.deleted = false AND m.member_status = 'active'
       WHERE ss.schedule_id = $1
       ORDER BY ss.slot_date ASC, ss.service_label, ss.slot_order`,
      [id]
    );
    return result.rows;
  }

  async updateStatus(id: number, status: string): Promise<void> {
    const result = await db().query(
      `UPDATE schedules SET status = $1, updated_at = NOW() WHERE id = $2`,
      [status, id]
    );
    if (result.rowCount === 0) {
      throw new Error('Schedule not found');
    }
  }

  async delete(id: number): Promise<void> {
    const result = await db().query(
      'DELETE FROM schedules WHERE id = $1',
      [id]
    );
    if (result.rowCount === 0) {
      throw new Error('Schedule not found');
    }
  }

  async createSlots(
    scheduleId: number,
    slots: { slotDate: string; serviceLabel: string; roleTypeId: number; memberId: number | null; slotOrder: number }[]
  ): Promise<void> {
    if (slots.length === 0) return;

    const values: unknown[] = [];
    const placeholders: string[] = [];
    let paramIndex = 1;

    for (const slot of slots) {
      placeholders.push(
        `($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4}, $${paramIndex + 5})`
      );
      values.push(scheduleId, slot.slotDate, slot.serviceLabel, slot.roleTypeId, slot.memberId, slot.slotOrder);
      paramIndex += 6;
    }

    await db().query(
      `INSERT INTO schedule_slots (schedule_id, slot_date, service_label, role_type_id, member_id, slot_order)
       VALUES ${placeholders.join(', ')}`,
      values
    );
  }

  async updateSlot(slotId: number, memberId: number | null): Promise<void> {
    const result = await db().query(
      'UPDATE schedule_slots SET member_id = $1 WHERE id = $2',
      [memberId, slotId]
    );
    if (result.rowCount === 0) {
      throw new Error('Slot not found');
    }
  }

  async deleteSlotsBySchedule(scheduleId: number): Promise<void> {
    await db().query(
      'DELETE FROM schedule_slots WHERE schedule_id = $1',
      [scheduleId]
    );
  }

  async getUnavailabilities(
    memberIds: number[],
    startDate: string,
    endDate: string
  ): Promise<MemberUnavailability[]> {
    if (memberIds.length === 0) return [];

    const result = await db().query(
      availabilityRows + `SELECT a.*, a.unavailable_date::text AS unavailable_date
        FROM availability a ORDER BY a.unavailable_date`,
      [memberIds, startDate, endDate]
    );
    return result.rows;
  }

  async getUnavailabilitiesWithNames(
    memberIds: number[],
    startDate: string,
    endDate: string
  ): Promise<UnavailabilityWithName[]> {
    if (memberIds.length === 0) return [];

    const result = await db().query(
      availabilityRows + `SELECT a.*, a.unavailable_date::text AS unavailable_date, m.full_name AS member_name
        FROM availability a JOIN members m ON m.id=a.member_id ORDER BY a.unavailable_date`,
      [memberIds, startDate, endDate]
    );
    return result.rows;
  }

  async setUnavailability(
    memberId: number,
    date: string,
    reason: string | null,
    createdBy: number,
    serviceLabel: string | null = null
  ): Promise<MemberUnavailability> {
    const result = await db().query(
      `INSERT INTO member_unavailabilities (member_id, unavailable_date, service_label, reason, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (member_id, unavailable_date, COALESCE(service_label, ''))
       DO UPDATE SET reason = $4, created_by = $5
       RETURNING *`,
      [memberId, date, serviceLabel, reason, createdBy]
    );
    return result.rows[0];
  }

  async removeUnavailability(memberId: number, date: string, serviceLabel: string | null = null): Promise<void> {
    if (serviceLabel) {
      await db().query(
        'DELETE FROM member_unavailabilities WHERE member_id = $1 AND unavailable_date = $2 AND service_label = $3',
        [memberId, date, serviceLabel]
      );
    } else {
      await db().query(
        'DELETE FROM member_unavailabilities WHERE member_id = $1 AND unavailable_date = $2 AND service_label IS NULL',
        [memberId, date]
      );
    }
  }

  async getRoleTypes(): Promise<ScheduleRoleType[]> {
    const result = await db().query(
      `SELECT srt.*,
              mr.name as ministry_role_name
       FROM schedule_role_types srt
       JOIN ministry_roles mr ON srt.ministry_role_id = mr.id
       ORDER BY srt.sort_order`
    );
    return result.rows;
  }


  async addToPersonPool(scheduleId: number, memberId: number, roleTypeId: number): Promise<void> {
    const result = await db().query('SELECT config FROM schedules WHERE id = $1', [scheduleId]);
    if (result.rows.length === 0) throw new Error('Schedule not found');

    const config = result.rows[0].config;
    const key = String(roleTypeId);
    if (!config.personPool) config.personPool = {};
    if (!config.personPool[key]) config.personPool[key] = [];

    if (!config.personPool[key].includes(memberId)) {
      config.personPool[key].push(memberId);
    }

    await db().query(
      'UPDATE schedules SET config = $1, updated_at = NOW() WHERE id = $2',
      [JSON.stringify(config), scheduleId]
    );
  }
}
