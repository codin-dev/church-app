import { db } from '../access/transaction';
import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import { RegistrationRequest } from '../types';

export class RegistrationRepository {
  async findById(id: number): Promise<RegistrationRequest | null> {
    const result = await pool.query(
      'SELECT * FROM registration_requests WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findAll(
    status?: 'pending' | 'approved' | 'rejected'
  ): Promise<RegistrationRequest[]> {
    // At most one row per request: the live number, else the latest cancelled one
    const select = `SELECT r.*, e.number AS registry_number, to_char(e.registered_on, 'YYYY-MM-DD') AS registry_date
       FROM registration_requests r
       LEFT JOIN LATERAL (
         SELECT x.number, x.registered_on FROM registry_entries x
         WHERE x.source_type = 'registration_request' AND x.source_id = r.id
         ORDER BY (x.cancelled_at IS NULL) DESC, x.id DESC LIMIT 1
       ) e ON TRUE`;
    const query = status
      ? `${select} WHERE r.status = $1 ORDER BY r.submitted_at DESC`
      : `${select} ORDER BY r.submitted_at DESC`;

    const params = status ? [status] : [];
    const result = await pool.query(query, params);

    return result.rows;
  }

  async create(data: Partial<RegistrationRequest>): Promise<RegistrationRequest> {
    const result = await db().query(
      `INSERT INTO registration_requests (
        first_name, last_name, birth_date, gender, email, phone_number,
        marital_status, baptism_date, baptism_church, baptised_by,
        address_city, address_street, address_street_no, notes,
        address_block_no, address_stairway, address_floor, address_appartment_no,
        spouse_name, spouse_religion, children, commitments_accepted_at, consent_accepted_at, commitments_text
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
      RETURNING *`,
      [
        data.first_name,
        data.last_name,
        data.birth_date,
        data.gender,
        data.email,
        data.phone_number,
        data.marital_status,
        data.baptism_date,
        data.baptism_church,
        data.baptised_by,
        data.address_city,
        data.address_street,
        data.address_street_no,
        data.notes,
        data.address_block_no,
        data.address_stairway,
        data.address_floor,
        data.address_appartment_no,
        data.spouse_name,
        data.spouse_religion,
        JSON.stringify(data.children ?? []),
        data.commitments_accepted_at,
        data.consent_accepted_at,
        data.commitments_text === null || data.commitments_text === undefined ? null : JSON.stringify(data.commitments_text),
      ]
    );

    return result.rows[0];
  }

  async approve(
    id: number,
    reviewedBy: number,
    memberId: number,
    client?: PoolClient
  ): Promise<RegistrationRequest | null> {
    const result = await (client ?? pool).query(
      `UPDATE registration_requests
       SET status = 'approved',
           reviewed_at = CURRENT_TIMESTAMP,
           reviewed_by = $1,
           member_id = $2
       WHERE id = $3 AND status = 'pending'
       RETURNING *`,
      [reviewedBy, memberId, id]
    );

    return result.rows[0] || null;
  }

  async reject(
    id: number,
    reviewedBy: number,
    reason: string,
    client?: PoolClient
  ): Promise<RegistrationRequest | null> {
    const result = await (client ?? pool).query(
      `UPDATE registration_requests
       SET status = 'rejected',
           reviewed_at = CURRENT_TIMESTAMP,
           reviewed_by = $1,
           rejection_reason = $2
       WHERE id = $3 AND status = 'pending'
       RETURNING *`,
      [reviewedBy, reason, id]
    );

    return result.rows[0] || null;
  }
}
