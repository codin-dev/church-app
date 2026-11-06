import type { PoolClient } from 'pg';
import type { Certificate } from './CertificateRepository';

export interface ReissueCertificateInput {
  certificateId: number;
  certificateNumber: string;
  filePath: string;
  /** The new outgoing registry row, taken without a source id */
  registryEntryId: number;
}

/** 'missing': the certificate was deleted; 'already_reissued': it already has a live number. */
export type ReissueResult =
  | { outcome: 'reissued'; certificate: Certificate }
  | { outcome: 'missing' }
  | { outcome: 'already_reissued' };

export class CertificateReissueRepository {
  /**
   * Gives the certificate its new number and PDF and points the new registry row at it.
   * Refused when the certificate is gone or already has a live number (another re-issue won):
   * the certificate row is locked first, so two re-issues cannot both pass the check.
   * The issue fields (issued_at, issued_by) stay those of the original issue.
   */
  async reissue(client: PoolClient, input: ReissueCertificateInput): Promise<ReissueResult> {
    const { rows: locked } = await client.query(
      'SELECT id FROM certificates WHERE id = $1 FOR UPDATE',
      [input.certificateId]
    );
    if (!locked[0]) return { outcome: 'missing' };

    const { rows: live } = await client.query(
      `SELECT 1 FROM registry_entries
       WHERE source_type = 'certificate' AND source_id = $1 AND cancelled_at IS NULL`,
      [input.certificateId]
    );
    if (live[0]) return { outcome: 'already_reissued' };

    const { rows } = await client.query(
      'UPDATE certificates SET certificate_number = $2, file_path = $3 WHERE id = $1 RETURNING *',
      [input.certificateId, input.certificateNumber, input.filePath]
    );
    await client.query(
      'UPDATE registry_entries SET source_id = $1 WHERE id = $2',
      [input.certificateId, input.registryEntryId]
    );
    return { outcome: 'reissued', certificate: rows[0] };
  }
}
