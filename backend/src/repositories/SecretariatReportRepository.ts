import { pool } from '../config/database';

export interface SecretariatReport {
  id: number;
  year: number;
  report_data: Record<string, unknown>;
  pptx_file_path: string | null;
  generated_at: Date;
  generated_by: number;
  created_at: Date;
}

export interface SecretariatReportListItem {
  id: number;
  year: number;
  generated_at: Date;
  generated_by: number;
  generated_by_name: string;
  pptx_file_path: string | null;
}

export class SecretariatReportRepository {
  async findAll(year?: number): Promise<SecretariatReportListItem[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIndex = 1;

    if (year) {
      conditions.push(`sr.year = $${paramIndex}`);
      params.push(year);
      paramIndex++;
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const result = await pool.query(
      `SELECT sr.id, sr.year, sr.generated_at, sr.generated_by, sr.pptx_file_path,
              COALESCE(u.email, 'Unknown') as generated_by_name
       FROM secretariat_reports sr
       LEFT JOIN users u ON sr.generated_by = u.id
       ${whereClause}
       ORDER BY sr.generated_at DESC`,
      params
    );

    return result.rows;
  }

  async findById(id: number): Promise<SecretariatReport | null> {
    const result = await pool.query(
      'SELECT * FROM secretariat_reports WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async create(data: {
    year: number;
    report_data: Record<string, unknown>;
    pptx_file_path: string | null;
    generated_by: number;
  }): Promise<SecretariatReport> {
    const result = await pool.query(
      `INSERT INTO secretariat_reports (year, report_data, pptx_file_path, generated_by)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [data.year, JSON.stringify(data.report_data), data.pptx_file_path, data.generated_by]
    );
    return result.rows[0];
  }

  async delete(id: number): Promise<void> {
    const result = await pool.query(
      'DELETE FROM secretariat_reports WHERE id = $1',
      [id]
    );
    if (result.rowCount === 0) {
      throw new Error('Report not found');
    }
  }

  // --- Data gathering queries for report generation ---

  async countActiveMembers(): Promise<number> {
    const result = await pool.query(
      `SELECT COUNT(*) as count FROM members
       WHERE is_registered_member = true AND member_status = 'active' AND deleted = false`
    );
    return parseInt(result.rows[0].count);
  }

  async countDependents(year: number): Promise<number> {
    const result = await pool.query(
      `SELECT COUNT(*) as count FROM members
       WHERE is_registered_member = false
         AND member_status = 'active'
         AND deleted = false
         AND birth_date IS NOT NULL
         AND EXTRACT(YEAR FROM AGE(MAKE_DATE($1, 12, 31), birth_date)) < 18`,
      [year]
    );
    return parseInt(result.rows[0].count);
  }

  async countFamilies(): Promise<number> {
    const result = await pool.query(
      `SELECT COUNT(DISTINCT fr.family_id) as count
       FROM family_relationships fr
       JOIN members m ON fr.member_id = m.id
       WHERE m.member_status = 'active' AND m.deleted = false`
    );
    return parseInt(result.rows[0].count);
  }

  async getMemberAgeDistribution(year: number): Promise<{ range: string; count: number }[]> {
    const result = await pool.query(
      `SELECT
        CASE
          WHEN age < 11 THEN '0-10'
          WHEN age < 21 THEN '11-20'
          WHEN age < 31 THEN '21-30'
          WHEN age < 41 THEN '31-40'
          WHEN age < 51 THEN '41-50'
          WHEN age < 61 THEN '51-60'
          WHEN age < 71 THEN '61-70'
          WHEN age < 81 THEN '71-80'
          ELSE '81+'
        END as range,
        COUNT(*) as count
       FROM (
         SELECT EXTRACT(YEAR FROM AGE(MAKE_DATE($1, 12, 31), birth_date))::INTEGER as age
         FROM members
         WHERE is_registered_member = true
           AND member_status = 'active'
           AND deleted = false
           AND birth_date IS NOT NULL
       ) ages
       GROUP BY range
       ORDER BY MIN(age)`,
      [year]
    );
    return result.rows.map(r => ({ range: r.range, count: parseInt(r.count) }));
  }

  async getDependentAgeDistribution(year: number): Promise<{ range: string; count: number }[]> {
    const result = await pool.query(
      `SELECT
        CASE
          WHEN age < 6 THEN '0-5'
          WHEN age < 11 THEN '6-10'
          ELSE '11-17'
        END as range,
        COUNT(*) as count
       FROM (
         SELECT EXTRACT(YEAR FROM AGE(MAKE_DATE($1, 12, 31), birth_date))::INTEGER as age
         FROM members
         WHERE is_registered_member = false
           AND member_status = 'active'
           AND deleted = false
           AND birth_date IS NOT NULL
           AND EXTRACT(YEAR FROM AGE(MAKE_DATE($1, 12, 31), birth_date)) < 18
       ) ages
       GROUP BY range
       ORDER BY MIN(age)`,
      [year]
    );
    return result.rows.map(r => ({ range: r.range, count: parseInt(r.count) }));
  }

  async getGenderDistribution(): Promise<{ M: number; F: number }> {
    const result = await pool.query(
      `SELECT gender, COUNT(*) as count FROM members
       WHERE is_registered_member = true AND member_status = 'active' AND deleted = false
       GROUP BY gender`
    );
    const dist = { M: 0, F: 0 };
    for (const row of result.rows) {
      if (row.gender === 'M') dist.M = parseInt(row.count);
      if (row.gender === 'F') dist.F = parseInt(row.count);
    }
    return dist;
  }

  async getNewMembers(year: number): Promise<{ name: string; date: string; method: string }[]> {
    const result = await pool.query(
      `SELECT full_name as name, member_since as date, member_method as method
       FROM members
       WHERE is_registered_member = true
         AND member_status = 'active'
         AND deleted = false
         AND EXTRACT(YEAR FROM member_since) = $1
       ORDER BY member_since`,
      [year]
    );
    return result.rows.map(r => ({
      name: r.name,
      date: r.date ? new Date(r.date).toISOString().split('T')[0] : '',
      method: r.method || 'B',
    }));
  }

  async getMembersLeft(year: number): Promise<{ name: string; date: string; reason: string }[]> {
    const result = await pool.query(
      `SELECT full_name as name, left_date as date, member_status as reason
       FROM members
       WHERE deleted = false
         AND member_status IN ('transfer', 'excluded', 'deceased')
         AND EXTRACT(YEAR FROM left_date) = $1
       ORDER BY left_date`,
      [year]
    );
    return result.rows.map(r => ({
      name: r.name,
      date: r.date ? new Date(r.date).toISOString().split('T')[0] : '',
      reason: r.reason,
    }));
  }

  async getEventsByYear(year: number): Promise<{
    baptisms: unknown[];
    blessings: unknown[];
    weddings: unknown[];
    ordinations: unknown[];
    funerals: unknown[];
  }> {
    const result = await pool.query(
      `SELECT * FROM events WHERE EXTRACT(YEAR FROM event_date) = $1 ORDER BY event_date`,
      [year]
    );

    const events = {
      baptisms: [] as unknown[],
      blessings: [] as unknown[],
      weddings: [] as unknown[],
      ordinations: [] as unknown[],
      funerals: [] as unknown[],
    };

    for (const row of result.rows) {
      const date = new Date(row.event_date).toISOString().split('T')[0];
      switch (row.event_type) {
        case 'baptism':
          events.baptisms.push({
            date,
            names: row.baptism_names,
            count: row.baptism_count,
            ministers: row.officiating_ministers,
          });
          break;
        case 'blessing':
          events.blessings.push({
            date,
            childName: row.blessing_child_name,
            parents: row.blessing_parents_names,
          });
          break;
        case 'wedding':
          events.weddings.push({
            date,
            bride: row.wedding_bride_name,
            groom: row.wedding_groom_name,
            ministers: row.officiating_ministers,
          });
          break;
        case 'ordination':
          events.ordinations.push({
            date,
            person: row.ordination_person_name,
            role: row.ordination_role,
          });
          break;
        case 'funeral':
          events.funerals.push({
            date,
            deceased: row.funeral_deceased_name,
            ministers: row.officiating_ministers,
          });
          break;
      }
    }

    return events;
  }
}
