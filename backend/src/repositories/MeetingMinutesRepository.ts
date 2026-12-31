import { db } from '../access/transaction';
import { pool } from '../config/database';
import { Logger } from '../utils/logger';

const logger = new Logger('MeetingMinutesRepository');

// ============================================================================
// Types & Interfaces
// ============================================================================

export interface MeetingMinute {
  id: number;
  meeting_number: string;
  meeting_date: Date;
  location: string | null;
  meeting_type: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type: string | null;
  is_regular: boolean;
  presided_by_member_id: number | null;
  secretary_member_id: number | null;
  open_issues: string | null;
  status: 'draft' | 'approved';
  committee_id: number | null;
  created_by: number | null;
  approved_by: number | null;
  approved_at: Date | null;
  signed_document_path: string | null;
  signed_document_uploaded_at: Date | null;
  signed_document_uploaded_by: number | null;
  created_at: Date;
  updated_at: Date;
  deleted: boolean;
}

export interface MeetingParticipant {
  id: number;
  meeting_id: number;
  member_id: number;
  present: boolean;
  created_at: Date;
}

export interface MeetingTopic {
  id: number;
  meeting_id: number;
  topic_order: number;
  subject: string;
  content: string;
  responsible_member_id: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface CreateMeetingMinuteData {
  meeting_number: string;
  meeting_date: Date;
  location?: string;
  meeting_type: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type?: string;
  is_regular?: boolean;
  presided_by_member_id?: number;
  secretary_member_id?: number;
  open_issues?: string;
  committee_id?: number;
  created_by: number;
}

export interface UpdateMeetingMinuteData {
  meeting_number?: string;
  meeting_date?: Date;
  location?: string;
  meeting_type?: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type?: string;
  is_regular?: boolean;
  presided_by_member_id?: number;
  secretary_member_id?: number;
  open_issues?: string;
  committee_id?: number;
}

export interface CreateTopicData {
  meeting_id: number;
  topic_order: number;
  subject: string;
  content: string;
  responsible_member_id?: number;
}

// ============================================================================
// Repository Class
// ============================================================================

export class MeetingMinutesRepository {
  // ========================================================================
  // Meeting Minutes CRUD
  // ========================================================================

  async create(data: CreateMeetingMinuteData): Promise<MeetingMinute> {
    const query = `
      INSERT INTO meeting_minutes (
        meeting_number, meeting_date, location, meeting_type, custom_meeting_type,
        is_regular, presided_by_member_id, secretary_member_id, open_issues,
        committee_id, created_by, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'draft')
      RETURNING *
    `;

    const values = [
      data.meeting_number,
      data.meeting_date,
      data.location || null,
      data.meeting_type,
      data.custom_meeting_type || null,
      data.is_regular !== undefined ? data.is_regular : true,
      data.presided_by_member_id || null,
      data.secretary_member_id || null,
      data.open_issues || null,
      data.committee_id || null,
      data.created_by,
    ];

    const result = await db().query(query, values);
    logger.info('Meeting minute created', { id: result.rows[0].id, meeting_number: result.rows[0].meeting_number });
    return result.rows[0];
  }

  async findById(id: number): Promise<MeetingMinute | null> {
    const query = `
      SELECT * FROM meeting_minutes
      WHERE id = $1 AND deleted = FALSE
    `;
    const result = await pool.query(query, [id]);
    return result.rows[0] || null;
  }

  async findByNumber(meetingNumber: string): Promise<MeetingMinute | null> {
    const query = `
      SELECT * FROM meeting_minutes
      WHERE meeting_number = $1 AND deleted = FALSE
    `;
    const result = await pool.query(query, [meetingNumber]);
    return result.rows[0] || null;
  }

  async findAll(filters?: {
    status?: 'draft' | 'approved';
    meeting_type?: string;
    committee_id?: number;
    from_date?: Date;
    to_date?: Date;
  }): Promise<MeetingMinute[]> {
    let query = `
      SELECT * FROM meeting_minutes
      WHERE deleted = FALSE
    `;
    const values: unknown[] = [];
    let paramCount = 1;

    if (filters?.status) {
      query += ` AND status = $${paramCount}`;
      values.push(filters.status);
      paramCount++;
    }

    if (filters?.meeting_type) {
      query += ` AND meeting_type = $${paramCount}`;
      values.push(filters.meeting_type);
      paramCount++;
    }

    if (filters?.committee_id) {
      query += ` AND committee_id = $${paramCount}`;
      values.push(filters.committee_id);
      paramCount++;
    }

    if (filters?.from_date) {
      query += ` AND meeting_date >= $${paramCount}`;
      values.push(filters.from_date);
      paramCount++;
    }

    if (filters?.to_date) {
      query += ` AND meeting_date <= $${paramCount}`;
      values.push(filters.to_date);
      paramCount++;
    }

    query += ` ORDER BY meeting_date DESC`;

    const result = await pool.query(query, values);
    return result.rows;
  }

  async update(id: number, data: UpdateMeetingMinuteData): Promise<MeetingMinute> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let paramCount = 1;

    if (data.meeting_number !== undefined) {
      fields.push(`meeting_number = $${paramCount}`);
      values.push(data.meeting_number);
      paramCount++;
    }
    if (data.meeting_date !== undefined) {
      fields.push(`meeting_date = $${paramCount}`);
      values.push(data.meeting_date);
      paramCount++;
    }
    if (data.location !== undefined) {
      fields.push(`location = $${paramCount}`);
      values.push(data.location);
      paramCount++;
    }
    if (data.meeting_type !== undefined) {
      fields.push(`meeting_type = $${paramCount}`);
      values.push(data.meeting_type);
      paramCount++;
    }
    if (data.custom_meeting_type !== undefined) {
      fields.push(`custom_meeting_type = $${paramCount}`);
      values.push(data.custom_meeting_type);
      paramCount++;
    }
    if (data.is_regular !== undefined) {
      fields.push(`is_regular = $${paramCount}`);
      values.push(data.is_regular);
      paramCount++;
    }
    if (data.presided_by_member_id !== undefined) {
      fields.push(`presided_by_member_id = $${paramCount}`);
      values.push(data.presided_by_member_id);
      paramCount++;
    }
    if (data.secretary_member_id !== undefined) {
      fields.push(`secretary_member_id = $${paramCount}`);
      values.push(data.secretary_member_id);
      paramCount++;
    }
    if (data.open_issues !== undefined) {
      fields.push(`open_issues = $${paramCount}`);
      values.push(data.open_issues);
      paramCount++;
    }
    if (data.committee_id !== undefined) {
      fields.push(`committee_id = $${paramCount}`);
      values.push(data.committee_id);
      paramCount++;
    }

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    values.push(id);
    const query = `
      UPDATE meeting_minutes
      SET ${fields.join(', ')}
      WHERE id = $${paramCount} AND deleted = FALSE
      RETURNING *
    `;

    const result = await pool.query(query, values);
    logger.info('Meeting minute updated', { id });
    return result.rows[0];
  }

  async approve(id: number, approved_by: number): Promise<MeetingMinute> {
    const query = `
      UPDATE meeting_minutes
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2 AND deleted = FALSE
      RETURNING *
    `;
    const result = await pool.query(query, [approved_by, id]);
    logger.info('Meeting minute approved', { id, approved_by });
    return result.rows[0];
  }

  async delete(id: number): Promise<void> {
    const query = `
      UPDATE meeting_minutes
      SET deleted = TRUE
      WHERE id = $1
    `;
    await pool.query(query, [id]);
    logger.info('Meeting minute soft deleted', { id });
  }

  // ========================================================================
  // Participants
  // ========================================================================

  async addParticipant(meeting_id: number, member_id: number, present: boolean = true): Promise<MeetingParticipant> {
    const query = `
      INSERT INTO meeting_participants (meeting_id, member_id, present)
      VALUES ($1, $2, $3)
      ON CONFLICT (meeting_id, member_id) DO UPDATE
      SET present = EXCLUDED.present
      RETURNING *
    `;
    const result = await pool.query(query, [meeting_id, member_id, present]);
    return result.rows[0];
  }

  async getParticipants(meeting_id: number): Promise<MeetingParticipant[]> {
    const query = `
      SELECT * FROM meeting_participants
      WHERE meeting_id = $1
      ORDER BY created_at
    `;
    const result = await pool.query(query, [meeting_id]);
    return result.rows;
  }

  async removeParticipant(meeting_id: number, member_id: number): Promise<void> {
    const query = `
      DELETE FROM meeting_participants
      WHERE meeting_id = $1 AND member_id = $2
    `;
    await pool.query(query, [meeting_id, member_id]);
  }

  async clearParticipants(meeting_id: number): Promise<void> {
    const query = `
      DELETE FROM meeting_participants
      WHERE meeting_id = $1
    `;
    await pool.query(query, [meeting_id]);
  }

  // ========================================================================
  // Topics
  // ========================================================================

  async createTopic(data: CreateTopicData): Promise<MeetingTopic> {
    const query = `
      INSERT INTO meeting_topics (
        meeting_id, topic_order, subject, content,
        responsible_member_id
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    const values = [
      data.meeting_id,
      data.topic_order,
      data.subject,
      data.content,
      data.responsible_member_id || null,
    ];
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  async getTopics(meeting_id: number): Promise<MeetingTopic[]> {
    const query = `
      SELECT * FROM meeting_topics
      WHERE meeting_id = $1
      ORDER BY topic_order
    `;
    const result = await pool.query(query, [meeting_id]);
    return result.rows;
  }

  async updateTopic(topic_id: number, data: Partial<CreateTopicData>): Promise<MeetingTopic> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let paramCount = 1;

    if (data.topic_order !== undefined) {
      fields.push(`topic_order = $${paramCount}`);
      values.push(data.topic_order);
      paramCount++;
    }
    if (data.subject !== undefined) {
      fields.push(`subject = $${paramCount}`);
      values.push(data.subject);
      paramCount++;
    }
    if (data.content !== undefined) {
      fields.push(`content = $${paramCount}`);
      values.push(data.content);
      paramCount++;
    }
    if (data.responsible_member_id !== undefined) {
      fields.push(`responsible_member_id = $${paramCount}`);
      values.push(data.responsible_member_id);
      paramCount++;
    }

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    values.push(topic_id);
    const query = `
      UPDATE meeting_topics
      SET ${fields.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0];
  }

  async deleteTopic(topic_id: number): Promise<void> {
    const query = `
      DELETE FROM meeting_topics
      WHERE id = $1
    `;
    await pool.query(query, [topic_id]);
  }

  async clearTopics(meeting_id: number): Promise<void> {
    const query = `
      DELETE FROM meeting_topics
      WHERE meeting_id = $1
    `;
    await pool.query(query, [meeting_id]);
  }

  // ========================================================================
  // Meeting Number Generation (PV-X/YEAR)
  // ========================================================================

  async getNextMeetingNumber(): Promise<string> {
    // Get the next meeting number without incrementing (for UI prefill)
    const counterResult = await pool.query(
      `SELECT setting_value FROM church_settings
       WHERE setting_key = 'meeting_minutes_counter'`
    );

    const yearResult = await pool.query(
      `SELECT setting_value FROM church_settings
       WHERE setting_key = 'meeting_minutes_year'`
    );

    let currentCounter = 0;
    if (counterResult.rows.length > 0 && counterResult.rows[0].setting_value) {
      currentCounter = parseInt(counterResult.rows[0].setting_value, 10);
    }

    let currentYear = new Date().getFullYear();
    if (yearResult.rows.length > 0 && yearResult.rows[0].setting_value) {
      currentYear = parseInt(yearResult.rows[0].setting_value, 10);
    }

    const nextNumber = currentCounter + 1;
    return `PV-${nextNumber}/${currentYear}`;
  }

  async generateMeetingNumber(): Promise<string> {
    // Use a transaction to safely increment the counter
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Lock the rows and get current values
      const counterResult = await client.query(
        `SELECT setting_value FROM church_settings
         WHERE setting_key = 'meeting_minutes_counter'
         FOR UPDATE`
      );

      const yearResult = await client.query(
        `SELECT setting_value FROM church_settings
         WHERE setting_key = 'meeting_minutes_year'
         FOR UPDATE`
      );

      let currentCounter = 0;
      if (counterResult.rows.length > 0 && counterResult.rows[0].setting_value) {
        currentCounter = parseInt(counterResult.rows[0].setting_value, 10);
      }

      let currentYear = new Date().getFullYear();
      let storedYear = currentYear;
      if (yearResult.rows.length > 0 && yearResult.rows[0].setting_value) {
        storedYear = parseInt(yearResult.rows[0].setting_value, 10);
      }

      // Check if year has changed - if so, reset counter
      let nextCounter = currentCounter + 1;
      if (storedYear !== currentYear) {
        nextCounter = 1; // Reset to 1 for new year
        // Update year setting
        await client.query(
          `UPDATE church_settings
           SET setting_value = $1, updated_at = CURRENT_TIMESTAMP
           WHERE setting_key = 'meeting_minutes_year'`,
          [currentYear.toString()]
        );
      }

      // Update counter
      await client.query(
        `UPDATE church_settings
         SET setting_value = $1, updated_at = CURRENT_TIMESTAMP
         WHERE setting_key = 'meeting_minutes_counter'`,
        [nextCounter.toString()]
      );

      await client.query('COMMIT');

      // Return format: PV-12/2025
      return `PV-${nextCounter}/${currentYear}`;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
