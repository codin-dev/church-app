import { pool } from '../config/database';
import { Event, EventType } from '../types';

export interface EventFilters {
  year?: number;
  eventType?: EventType;
}

const DATE_FIELDS = ['event_date', 'blessing_child_birthdate'] as const;

/**
 * The event form sends "" for the fields of the other event types; Postgres rejects "" for DATE
 * columns, so an empty date becomes NULL. Text fields keep "" so that clearing one still saves.
 */
function withoutEmptyDates(eventData: Partial<Event>): Partial<Event> {
  const cleaned: Partial<Event> = { ...eventData };
  for (const field of DATE_FIELDS) {
    if ((cleaned[field] as unknown) === '') cleaned[field] = undefined;
  }
  return cleaned;
}

export class EventRepository {
  async findAll(filters: EventFilters = {}): Promise<Event[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (filters.year) {
      conditions.push(`EXTRACT(YEAR FROM event_date) = $${paramIndex}`);
      params.push(filters.year);
      paramIndex++;
    }

    if (filters.eventType) {
      conditions.push(`event_type = $${paramIndex}`);
      params.push(filters.eventType);
      paramIndex++;
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const result = await pool.query(
      `SELECT * FROM events
       ${whereClause}
       ORDER BY event_date DESC`,
      params
    );

    return result.rows;
  }

  async findById(id: number): Promise<Event | null> {
    const result = await pool.query(
      'SELECT * FROM events WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async create(eventData: Partial<Event>, userId: number): Promise<Event> {
    const {
      event_type,
      event_date,
      description,
      baptism_names,
      baptism_count,
      blessing_parents_names,
      blessing_child_name,
      blessing_child_birthdate,
      wedding_bride_name,
      wedding_groom_name,
      ordination_person_name,
      ordination_role,
      funeral_deceased_name,
      officiating_ministers,
    } = withoutEmptyDates(eventData);

    const result = await pool.query(
      `INSERT INTO events (
        event_type, event_date, description,
        baptism_names, baptism_count,
        blessing_parents_names, blessing_child_name, blessing_child_birthdate,
        wedding_bride_name, wedding_groom_name,
        ordination_person_name, ordination_role,
        funeral_deceased_name,
        officiating_ministers,
        created_by, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16
      ) RETURNING *`,
      [
        event_type, event_date, description,
        baptism_names, baptism_count,
        blessing_parents_names, blessing_child_name, blessing_child_birthdate,
        wedding_bride_name, wedding_groom_name,
        ordination_person_name, ordination_role,
        funeral_deceased_name,
        officiating_ministers,
        userId, userId,
      ]
    );

    return result.rows[0];
  }

  async update(id: number, eventData: Partial<Event>, userId: number): Promise<Event> {
    const existingEvent = await this.findById(id);
    if (!existingEvent) {
      throw new Error('Event not found');
    }
    eventData = withoutEmptyDates(eventData);

    const result = await pool.query(
      `UPDATE events SET
        event_type = COALESCE($1, event_type),
        event_date = COALESCE($2, event_date),
        description = COALESCE($3, description),
        baptism_names = COALESCE($4, baptism_names),
        baptism_count = COALESCE($5, baptism_count),
        blessing_parents_names = COALESCE($6, blessing_parents_names),
        blessing_child_name = COALESCE($7, blessing_child_name),
        blessing_child_birthdate = COALESCE($8, blessing_child_birthdate),
        wedding_bride_name = COALESCE($9, wedding_bride_name),
        wedding_groom_name = COALESCE($10, wedding_groom_name),
        ordination_person_name = COALESCE($11, ordination_person_name),
        ordination_role = COALESCE($12, ordination_role),
        funeral_deceased_name = COALESCE($13, funeral_deceased_name),
        officiating_ministers = COALESCE($14, officiating_ministers),
        updated_by = $15,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $16
      RETURNING *`,
      [
        eventData.event_type,
        eventData.event_date,
        eventData.description,
        eventData.baptism_names,
        eventData.baptism_count,
        eventData.blessing_parents_names,
        eventData.blessing_child_name,
        eventData.blessing_child_birthdate,
        eventData.wedding_bride_name,
        eventData.wedding_groom_name,
        eventData.ordination_person_name,
        eventData.ordination_role,
        eventData.funeral_deceased_name,
        eventData.officiating_ministers,
        userId,
        id,
      ]
    );

    return result.rows[0];
  }

  async delete(id: number): Promise<void> {
    await pool.query('DELETE FROM events WHERE id = $1', [id]);
  }

  async getStatisticsByYear(year: number): Promise<{
    baptisms: number;
    blessings: number;
    weddings: number;
    ordinations: number;
    funerals: number;
    total: number;
  }> {
    const result = await pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE event_type = 'baptism') as baptisms,
        COUNT(*) FILTER (WHERE event_type = 'blessing') as blessings,
        COUNT(*) FILTER (WHERE event_type = 'wedding') as weddings,
        COUNT(*) FILTER (WHERE event_type = 'ordination') as ordinations,
        COUNT(*) FILTER (WHERE event_type = 'funeral') as funerals,
        COUNT(*) as total
      FROM events
      WHERE EXTRACT(YEAR FROM event_date) = $1`,
      [year]
    );

    return {
      baptisms: parseInt(result.rows[0].baptisms || '0'),
      blessings: parseInt(result.rows[0].blessings || '0'),
      weddings: parseInt(result.rows[0].weddings || '0'),
      ordinations: parseInt(result.rows[0].ordinations || '0'),
      funerals: parseInt(result.rows[0].funerals || '0'),
      total: parseInt(result.rows[0].total || '0'),
    };
  }

  async getAvailableYears(): Promise<number[]> {
    const result = await pool.query(
      `SELECT DISTINCT EXTRACT(YEAR FROM event_date)::INTEGER as year
       FROM events
       ORDER BY year DESC`
    );
    return result.rows.map(row => row.year);
  }
}
