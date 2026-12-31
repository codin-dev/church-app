import { db } from '../access/transaction';
import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import { BaptismRequest } from '../types';

export class BaptismRequestRepository {
  async findById(id: number): Promise<BaptismRequest | null> {
    const result = await pool.query(
      'SELECT * FROM baptism_requests WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findAll(
    status?: 'pending' | 'approved' | 'rejected' | 'completed'
  ): Promise<BaptismRequest[]> {
    // At most one row per request: the live number, else the latest cancelled one
    const select = `SELECT r.*, e.number AS registry_number, to_char(e.registered_on, 'YYYY-MM-DD') AS registry_date
       FROM baptism_requests r
       LEFT JOIN LATERAL (
         SELECT x.number, x.registered_on FROM registry_entries x
         WHERE x.source_type = 'baptism_request' AND x.source_id = r.id
         ORDER BY (x.cancelled_at IS NULL) DESC, x.id DESC LIMIT 1
       ) e ON TRUE`;
    const query = status
      ? `${select} WHERE r.status = $1 ORDER BY r.created_at DESC`
      : `${select} ORDER BY r.created_at DESC`;

    const params = status ? [status] : [];
    const result = await pool.query(query, params);

    return result.rows;
  }

  async create(data: Partial<BaptismRequest>): Promise<BaptismRequest> {
    const result = await db().query(
      `INSERT INTO baptism_requests (
        first_name, last_name, birth_date, birth_place, birth_county,
        residence_city, residence_address, phone, email, baptism_date,
        notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        data.first_name,
        data.last_name,
        data.birth_date,
        data.birth_place,
        data.birth_county,
        data.residence_city,
        data.residence_address,
        data.phone,
        data.email || null,
        data.baptism_date || null,
        data.notes || null,
      ]
    );

    return result.rows[0];
  }

  async update(
    id: number,
    data: Partial<BaptismRequest>
  ): Promise<BaptismRequest> {
    const result = await pool.query(
      `UPDATE baptism_requests
       SET first_name = COALESCE($1, first_name),
           last_name = COALESCE($2, last_name),
           birth_date = COALESCE($3, birth_date),
           birth_place = COALESCE($4, birth_place),
           birth_county = COALESCE($5, birth_county),
           residence_city = COALESCE($6, residence_city),
           residence_address = COALESCE($7, residence_address),
           phone = COALESCE($8, phone),
           email = COALESCE($9, email),
           baptism_date = COALESCE($10, baptism_date),
           notes = COALESCE($11, notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $12
       RETURNING *`,
      [
        data.first_name,
        data.last_name,
        data.birth_date,
        data.birth_place,
        data.birth_county,
        data.residence_city,
        data.residence_address,
        data.phone,
        data.email,
        data.baptism_date,
        data.notes,
        id,
      ]
    );

    return result.rows[0];
  }

  async approve(
    id: number,
    pdfPath?: string,
    client?: PoolClient
  ): Promise<BaptismRequest | null> {
    const result = await (client ?? pool).query(
      `UPDATE baptism_requests
       SET status = 'approved',
           approved_at = CURRENT_TIMESTAMP,
           pdf_path = COALESCE($1, pdf_path),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND status = 'pending'
       RETURNING *`,
      [pdfPath || null, id]
    );

    return result.rows[0] || null;
  }

  async reject(
    id: number,
    reason: string,
    client?: PoolClient
  ): Promise<BaptismRequest | null> {
    const result = await (client ?? pool).query(
      `UPDATE baptism_requests
       SET status = 'rejected',
           approved_at = CURRENT_TIMESTAMP,
           rejection_reason = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND status = 'pending'
       RETURNING *`,
      [reason, id]
    );

    return result.rows[0] || null;
  }

  async complete(id: number): Promise<BaptismRequest> {
    const result = await pool.query(
      `UPDATE baptism_requests
       SET status = 'completed',
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [id]
    );

    return result.rows[0];
  }

  async setPdfPath(id: number, pdfPath: string): Promise<BaptismRequest> {
    const result = await pool.query(
      `UPDATE baptism_requests
       SET pdf_path = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [pdfPath, id]
    );

    return result.rows[0];
  }

  async delete(id: number): Promise<void> {
    await pool.query('DELETE FROM baptism_requests WHERE id = $1', [id]);
  }
}
