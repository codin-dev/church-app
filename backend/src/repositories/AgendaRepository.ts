import { db } from '../access/transaction';

export type AgendaCategory = 'wedding' | 'funeral' | 'baptism' | 'blessing' | 'visit' | 'meeting' | 'service' | 'other';

/** An agenda event as stored, with the names of the people around it. */
export interface AgendaEventRow {
  id: number;
  title: string;
  category: AgendaCategory;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  notes: string | null;
  responsible_user_id: number | null;
  responsible_name: string | null;
  created_by: number | null;
  created_by_name: string | null;
  updated_at: Date;
}

export interface AgendaEventValues {
  title: string;
  category: AgendaCategory;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  responsibleUserId: number | null;
}

export interface AgendaPerson {
  user_id: number;
  name: string;
}

/** A user's name: the linked member's, else the email. */
const personName = (alias: string) =>
  `COALESCE((SELECT m.full_name FROM users u JOIN members m ON m.id = u.member_id WHERE u.id = ${alias}),
            (SELECT u.email FROM users u WHERE u.id = ${alias}))`;

const SELECT = `
  SELECT e.id, e.title, e.category, to_char(e.event_date, 'YYYY-MM-DD') AS event_date,
         to_char(e.start_time, 'HH24:MI') AS start_time, to_char(e.end_time, 'HH24:MI') AS end_time,
         e.location, e.notes, e.responsible_user_id, ${personName('e.responsible_user_id')} AS responsible_name,
         e.created_by, ${personName('e.created_by')} AS created_by_name, e.updated_at
  FROM agenda_events e`;

const COLUMNS = (v: AgendaEventValues) =>
  [v.title, v.category, v.eventDate, v.startTime, v.endTime, v.location, v.notes, v.responsibleUserId];

export class AgendaRepository {
  async list(from: string, to: string): Promise<AgendaEventRow[]> {
    const result = await db().query(
      `${SELECT} WHERE e.event_date BETWEEN $1 AND $2 ORDER BY e.event_date, e.start_time NULLS FIRST, e.id`,
      [from, to]
    );
    return result.rows;
  }

  async findById(id: number): Promise<AgendaEventRow | null> {
    const result = await db().query(`${SELECT} WHERE e.id = $1 FOR UPDATE OF e`, [id]);
    return result.rows[0] ?? null;
  }

  async create(values: AgendaEventValues, userId: number, reminderCovered: boolean): Promise<AgendaEventRow> {
    const result = await db().query(
      `INSERT INTO agenda_events (title, category, event_date, start_time, end_time, location, notes,
         responsible_user_id, reminder_sent_at, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9::boolean THEN NOW() END, $10, $10) RETURNING id`,
      [...COLUMNS(values), reminderCovered, userId]
    );
    return (await this.findById(result.rows[0].id))!;
  }

  /** A moved date starts the reminder over, unless it would come too late anyway. */
  async update(id: number, values: AgendaEventValues, userId: number, dateMoved: boolean, reminderCovered: boolean): Promise<AgendaEventRow> {
    await db().query(
      `UPDATE agenda_events
       SET title = $1, category = $2, event_date = $3, start_time = $4, end_time = $5, location = $6, notes = $7,
           responsible_user_id = $8,
           reminder_sent_at = CASE WHEN NOT $9::boolean THEN reminder_sent_at WHEN $10::boolean THEN NOW() END,
           updated_by = $11, updated_at = NOW()
       WHERE id = $12`,
      [...COLUMNS(values), dateMoved, reminderCovered, userId, id]
    );
    return (await this.findById(id))!;
  }

  async delete(id: number): Promise<void> {
    await db().query('DELETE FROM agenda_events WHERE id = $1', [id]);
  }

  /** Events on that day whose reminder has not gone out, marked as sent in the same step. */
  async claimReminders(eventDate: string): Promise<AgendaEventRow[]> {
    const claimed = await db().query<{ id: number }>(
      `UPDATE agenda_events SET reminder_sent_at = NOW()
       WHERE event_date = $1 AND reminder_sent_at IS NULL RETURNING id`,
      [eventDate]
    );
    if (claimed.rowCount === 0) return [];
    const result = await db().query(
      `${SELECT} WHERE e.id = ANY($1::int[]) ORDER BY e.start_time NULLS FIRST, e.id`,
      [claimed.rows.map(row => row.id)]
    );
    return result.rows;
  }

  /** Active users holding the permission, by name; the admin role alone does not count. */
  async findPeopleWithPermission(permission: string): Promise<AgendaPerson[]> {
    const result = await db().query(
      `SELECT DISTINCT u.id AS user_id, COALESCE(m.full_name, u.email) AS name
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id AND p.name = $1
       JOIN users u ON u.id = ur.user_id AND u.is_active = true
       LEFT JOIN members m ON m.id = u.member_id
       ORDER BY name`,
      [permission]
    );
    return result.rows;
  }

  async findPersonName(userId: number): Promise<string | null> {
    const result = await db().query(`SELECT ${personName('$1::int')} AS name`, [userId]);
    return result.rows[0]?.name ?? null;
  }

  async findFeedToken(userId: number): Promise<string | null> {
    const result = await db().query('SELECT token FROM agenda_feed_tokens WHERE user_id = $1', [userId]);
    return result.rows[0]?.token ?? null;
  }

  async saveFeedToken(userId: number, token: string): Promise<void> {
    await db().query(
      `INSERT INTO agenda_feed_tokens (user_id, token) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET token = EXCLUDED.token, created_at = NOW(), last_used_at = NULL`,
      [userId, token]
    );
  }

  /** The owner of a feed link, while their account is active; marks the link as used. */
  async useFeedToken(token: string): Promise<{ userId: number; roles: string[]; permissions: string[] } | null> {
    const result = await db().query(
      `UPDATE agenda_feed_tokens t SET last_used_at = NOW()
       FROM users u
       WHERE t.token = $1 AND u.id = t.user_id AND u.is_active = true
       RETURNING t.user_id,
         ARRAY(SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = t.user_id) AS roles,
         ARRAY(SELECT DISTINCT p.name FROM user_roles ur
               JOIN role_permissions rp ON rp.role_id = ur.role_id
               JOIN permissions p ON p.id = rp.permission_id
               WHERE ur.user_id = t.user_id) AS permissions`,
      [token]
    );
    const row = result.rows[0];
    return row ? { userId: row.user_id, roles: row.roles, permissions: row.permissions } : null;
  }
}
