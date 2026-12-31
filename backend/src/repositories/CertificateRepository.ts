import { db } from '../access/transaction';
import { pool } from '../config/database';
import { PoolClient } from 'pg';

// Certificate Request (cerere) - member submits this
export interface CertificateRequest {
  id: number;
  member_id: number | null;
  member_name?: string;
  certificate_type: string;
  status: 'pending' | 'approved' | 'rejected' | 'issued';
  requested_at: Date;
  requested_by: number | null;
  approved_at: Date | null;
  approved_by: number | null;
  rejection_reason: string | null;
  notes: string | null;
  request_file_path: string | null; // PDF of the request itself (e.g., transfer request document)
  request_source: 'member' | 'public';
  applicant_contact: string | null;
  applicant_contact_method: 'email' | 'phone' | null;
  applicant_verified_at: Date | null;
  // Denormalized member data
  member_full_name?: string;
  member_email?: string;
  member_phone_number?: string;
  member_birth_date?: Date;
  member_baptism_date?: string;
  member_baptism_church?: string;
  member_since?: Date;
}

// Issued Certificate - created after approval
export interface Certificate {
  id: number;
  request_id: number;
  file_path: string;
  certificate_number: string | null;
  issued_at: Date;
  issued_by: number | null;
  created_at: Date;
}

// Combined view for convenience
export interface CertificateRequestWithCertificate extends CertificateRequest {
  certificate?: Certificate;
  /** The certificate's number was cancelled in the document registry (admin list only). */
  certificate_registry_cancelled?: boolean;
}

export class CertificateRepository {
  // ===== CERTIFICATE REQUESTS =====

  async findRequestById(id: number): Promise<CertificateRequest | null> {
    const result = await pool.query(
      'SELECT * FROM certificate_requests WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findRequestsByMemberId(
    memberId: number,
    status?: 'pending' | 'approved' | 'rejected' | 'issued',
    certificateType?: string
  ): Promise<CertificateRequest[]> {
    let query = `
      SELECT cr.*, cr.member_full_name as member_name
      FROM certificate_requests cr
      WHERE cr.member_id = $1
    `;
    const params: unknown[] = [memberId];
    let paramIndex = 2;

    if (status) {
      query += ` AND cr.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (certificateType) {
      query += ` AND cr.certificate_type = $${paramIndex}`;
      params.push(certificateType);
      paramIndex++;
    }

    query += ' ORDER BY cr.requested_at DESC';

    const result = await pool.query(query, params);
    return result.rows;
  }

  async findAllRequests(
    status?: 'pending' | 'approved' | 'rejected' | 'issued',
    certificateType?: string
  ): Promise<CertificateRequest[]> {
    let query = `
      SELECT cr.*, cr.member_full_name as member_name
      FROM certificate_requests cr
      WHERE 1=1
    `;
    const params: unknown[] = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND cr.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (certificateType) {
      query += ` AND cr.certificate_type = $${paramIndex}`;
      params.push(certificateType);
      paramIndex++;
    }

    query += ' ORDER BY cr.requested_at DESC';

    const result = await pool.query(query, params);
    return result.rows;
  }

  async createRequest(
    memberId: number,
    certificateType: string,
    requestedBy: number | null,
    notes?: string
  ): Promise<CertificateRequest> {
    // Insert certificate request with member snapshot data
    const result = await db().query(
      `INSERT INTO certificate_requests (
        member_id, certificate_type, requested_by, notes, status,
        member_full_name, member_email, member_phone_number, member_birth_date, member_gender,
        member_address_city, member_address_street, member_address_street_no, member_address_block_no,
        member_address_stairway, member_address_floor, member_address_appartment_no,
        member_baptism_date, member_baptism_church, member_baptised_by, member_since, member_method
      )
       SELECT
        $1, $2, $3, $4, 'pending',
        m.full_name, m.email, m.phone_number, m.birth_date, m.gender,
        m.address_city, m.address_street, m.address_street_no, m.address_block_no,
        m.address_stairway, m.address_floor, m.address_appartment_no,
        m.baptism_date, m.baptism_church, m.baptised_by, m.member_since, m.member_method
       FROM members m
       WHERE m.id = $1
       RETURNING *`,
      [memberId, certificateType, requestedBy, notes || null]
    );
    return result.rows[0];
  }

  async createPublicRequest(data: {
    applicantName: string;
    contact: string;
    contactMethod: 'email' | 'phone';
    certificateType: string;
    notes: string;
  }, client: PoolClient): Promise<CertificateRequest> {
    const result = await client.query(
      `INSERT INTO certificate_requests (
        member_id, certificate_type, requested_by, notes, status, member_full_name,
        member_email, member_phone_number, request_source, applicant_contact,
        applicant_contact_method, privacy_notice_accepted_at
      )
      VALUES (
        NULL, $1, NULL, $2, 'pending', $3,
        NULL, NULL, 'public', $4, $5, CURRENT_TIMESTAMP
      )
      RETURNING *`,
      [
        data.certificateType,
        data.notes,
        data.applicantName,
        data.contact,
        data.contactMethod,
      ]
    );
    return result.rows[0];
  }

  /** Runs in the caller's transaction; also points the certificate's registry row at the new certificate. */
  async issueRequest(client: PoolClient, input: {
    id: number;
    approvedBy: number;
    confirmPublicApplicant: boolean;
    notes: string | undefined;
    filePath: string;
    certificateNumber: string;
    registryEntryId: number;
  }): Promise<{ request: CertificateRequest; certificate: Certificate } | null> {
    const requestResult = await client.query(
      `UPDATE certificate_requests
       SET status = 'issued',
           approved_at = CURRENT_TIMESTAMP,
           approved_by = $1,
           notes = COALESCE($2, notes),
           applicant_verified_at = CASE WHEN request_source = 'public' THEN CURRENT_TIMESTAMP ELSE applicant_verified_at END,
           applicant_verified_by = CASE WHEN request_source = 'public' THEN $1 ELSE applicant_verified_by END
       WHERE id = $3
         AND status = 'pending'
         AND (request_source <> 'public' OR $4 = TRUE)
       RETURNING *`,
      [input.approvedBy, input.notes ?? null, input.id, input.confirmPublicApplicant]
    );
    if (!requestResult.rows[0]) return null;

    const certificateResult = await client.query(
      `INSERT INTO certificates (request_id, file_path, certificate_number, issued_by)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [input.id, input.filePath, input.certificateNumber, input.approvedBy]
    );
    const certificate: Certificate = certificateResult.rows[0];
    await client.query(
      'UPDATE registry_entries SET source_id = $1 WHERE id = $2',
      [certificate.id, input.registryEntryId]
    );
    return { request: requestResult.rows[0], certificate };
  }

  async rejectRequest(
    id: number,
    approvedBy: number,
    rejectionReason: string,
    client?: PoolClient
  ): Promise<CertificateRequest | null> {
    const result = await (client ?? pool).query(
      `UPDATE certificate_requests
       SET status = 'rejected',
           approved_at = CURRENT_TIMESTAMP,
           approved_by = $1,
           rejection_reason = $2
       WHERE id = $3 AND status = 'pending'
       RETURNING *`,
      [approvedBy, rejectionReason, id]
    );
    return result.rows[0] || null;
  }

  async updateRequestNotes(id: number, notes: string): Promise<void> {
    await pool.query(
      `UPDATE certificate_requests
       SET notes = $1
       WHERE id = $2`,
      [notes, id]
    );
  }

  async updateRequestFilePath(id: number, requestFilePath: string): Promise<void> {
    await pool.query(
      `UPDATE certificate_requests
       SET request_file_path = $1
       WHERE id = $2`,
      [requestFilePath, id]
    );
  }

  async deleteRequest(id: number): Promise<void> {
    await pool.query('DELETE FROM certificate_requests WHERE id = $1', [id]);
  }

  // ===== ISSUED CERTIFICATES =====

  async findCertificateById(id: number): Promise<Certificate | null> {
    const result = await pool.query(
      'SELECT * FROM certificates WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findCertificateByRequestId(requestId: number): Promise<Certificate | null> {
    const result = await pool.query(
      'SELECT * FROM certificates WHERE request_id = $1',
      [requestId]
    );
    return result.rows[0] || null;
  }

  async findAllCertificates(): Promise<Certificate[]> {
    const result = await pool.query(
      'SELECT * FROM certificates ORDER BY issued_at DESC'
    );
    return result.rows;
  }

  async findCertificatesByMemberId(memberId: number): Promise<Certificate[]> {
    const result = await pool.query(
      `SELECT c.*
       FROM certificates c
       JOIN certificate_requests cr ON c.request_id = cr.id
       WHERE cr.member_id = $1
       ORDER BY c.issued_at DESC`,
      [memberId]
    );
    return result.rows;
  }

  /** The registry's next free number for the year (1 when the year has no row yet). */
  async getNextRegistryNumber(year: number): Promise<number> {
    const result = await pool.query('SELECT next_number FROM registry_years WHERE year = $1', [year]);
    return result.rows[0]?.next_number ?? 1;
  }

  async updateCertificateFilePath(id: number, filePath: string): Promise<void> {
    await pool.query(
      'UPDATE certificates SET file_path = $1 WHERE id = $2',
      [filePath, id]
    );
  }

  // ===== COMBINED VIEWS =====

  async findRequestWithCertificate(requestId: number): Promise<CertificateRequestWithCertificate | null> {
    const result = await pool.query(
      `SELECT
        cr.*,
        cr.member_full_name as member_name,
        row_to_json(c.*) as certificate
       FROM certificate_requests cr
       LEFT JOIN certificates c ON c.request_id = cr.id
       WHERE cr.id = $1`,
      [requestId]
    );

    if (!result.rows[0]) return null;

    const row = result.rows[0];
    return {
      ...row,
      certificate: row.certificate || undefined
    };
  }

  async findAllRequestsWithCertificates(
    status?: 'pending' | 'approved' | 'rejected' | 'issued'
  ): Promise<CertificateRequestWithCertificate[]> {
    let query = `
      SELECT
        cr.*,
        cr.member_full_name as member_name,
        row_to_json(c.*) as certificate,
        -- Cancelled and not re-issued: no live number, at least one cancelled one
        (EXISTS (
          SELECT 1 FROM registry_entries re
          WHERE re.source_type = 'certificate' AND re.source_id = c.id AND re.cancelled_at IS NOT NULL
        ) AND NOT EXISTS (
          SELECT 1 FROM registry_entries re
          WHERE re.source_type = 'certificate' AND re.source_id = c.id AND re.cancelled_at IS NULL
        )) AS certificate_registry_cancelled
       FROM certificate_requests cr
       LEFT JOIN certificates c ON c.request_id = cr.id
       WHERE 1=1
    `;
    const params: unknown[] = [];

    if (status) {
      query += ` AND cr.status = $1`;
      params.push(status);
    }

    query += ' ORDER BY cr.requested_at DESC';

    const result = await pool.query(query, params);
    return result.rows.map(row => ({
      ...row,
      certificate: row.certificate || undefined
    }));
  }

  async findRequestsWithCertificatesByMemberId(
    memberId: number,
    status?: 'pending' | 'approved' | 'rejected' | 'issued'
  ): Promise<CertificateRequestWithCertificate[]> {
    let query = `
      SELECT
        cr.*,
        cr.member_full_name as member_name,
        row_to_json(c.*) as certificate
       FROM certificate_requests cr
       LEFT JOIN certificates c ON c.request_id = cr.id
       WHERE cr.member_id = $1
    `;
    const params: unknown[] = [memberId];

    if (status) {
      query += ` AND cr.status = $2`;
      params.push(status);
    }

    query += ' ORDER BY cr.requested_at DESC';

    const result = await pool.query(query, params);
    return result.rows.map(row => ({
      ...row,
      certificate: row.certificate || undefined
    }));
  }
}
