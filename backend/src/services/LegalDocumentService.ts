import { pool } from '../config/database';
import { LegalDocument, LegalDocumentType } from '../types';
import { NotFoundError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { displayChurchName } from '../utils/churchName';
import { SettingsService } from './SettingsService';
import { fillLegalPlaceholders } from './legalPlaceholders';

const logger = new Logger('LegalDocumentService');

export class LegalDocumentService {
  constructor(private settings: Pick<SettingsService, 'getSetting'> = new SettingsService()) {}

  /** The text as people read it: the church's name and contact email in place of the placeholders */
  private async filled(document: LegalDocument): Promise<LegalDocument> {
    const [name, email] = await Promise.all([
      this.settings.getSetting('church_name').catch(() => null),
      this.settings.getSetting('church_email').catch(() => null),
    ]);
    return { ...document, content: fillLegalPlaceholders(document.content, { churchName: displayChurchName(name), churchEmail: email }) };
  }

  /**
   * Get the current (most recent) version of a legal document
   */
  async getCurrentDocument(documentType: LegalDocumentType): Promise<LegalDocument> {
    const result = await pool.query(
      `SELECT * FROM legal_documents
       WHERE document_type = $1
       AND effective_date <= CURRENT_TIMESTAMP
       ORDER BY effective_date DESC, created_at DESC
       LIMIT 1`,
      [documentType]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError(`Document de tip ${documentType} nu a fost găsit`);
    }

    return this.filled(result.rows[0]);
  }

  /**
   * Get a specific version of a legal document
   */
  async getDocumentByVersion(
    documentType: LegalDocumentType,
    version: string
  ): Promise<LegalDocument> {
    const result = await pool.query(
      `SELECT * FROM legal_documents
       WHERE document_type = $1 AND version = $2`,
      [documentType, version]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError(`Document de tip ${documentType} versiunea ${version} nu a fost găsit`);
    }

    return this.filled(result.rows[0]);
  }

  /**
   * Get all versions of a legal document
   */
  async getAllVersions(documentType: LegalDocumentType): Promise<LegalDocument[]> {
    const result = await pool.query(
      `SELECT * FROM legal_documents
       WHERE document_type = $1
       ORDER BY effective_date DESC, created_at DESC`,
      [documentType]
    );

    return result.rows;
  }

  /**
   * Create a new version of a legal document
   */
  async createDocument(
    documentType: LegalDocumentType,
    version: string,
    content: string,
    effectiveDate: Date,
    createdBy: number
  ): Promise<LegalDocument> {
    const result = await pool.query(
      `INSERT INTO legal_documents (document_type, version, content, effective_date, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [documentType, version, content, effectiveDate, createdBy]
    );

    logger.info('Legal document created', {
      documentType,
      version,
      effectiveDate,
      createdBy,
    });

    return result.rows[0];
  }

  /**
   * Update an existing legal document (before effective date)
   */
  async updateDocument(
    id: number,
    content: string,
    effectiveDate?: Date
  ): Promise<LegalDocument> {
    const fields: string[] = ['content = $2'];
    const params: any[] = [id, content];
    let paramIndex = 3;

    if (effectiveDate) {
      fields.push(`effective_date = $${paramIndex}`);
      params.push(effectiveDate);
      paramIndex++;
    }

    const result = await pool.query(
      `UPDATE legal_documents
       SET ${fields.join(', ')}
       WHERE id = $1
       RETURNING *`,
      params
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('Document nu a fost găsit');
    }

    logger.info('Legal document updated', { id });

    return result.rows[0];
  }

  /**
   * Delete a legal document (only if not yet effective)
   */
  async deleteDocument(id: number): Promise<void> {
    const result = await pool.query(
      `DELETE FROM legal_documents
       WHERE id = $1 AND effective_date > CURRENT_TIMESTAMP
       RETURNING id`,
      [id]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('Document nu a fost găsit sau este deja în vigoare');
    }

    logger.info('Legal document deleted', { id });
  }
}
