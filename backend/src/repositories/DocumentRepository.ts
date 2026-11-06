import { pool } from '../config/database';
import { Document, DocumentCategory } from '../types';

export interface CreateDocumentData {
  member_id: number;
  file_name: string;
  original_name: string;
  file_path: string;
  file_size: number;
  file_type: string;
  category: DocumentCategory;
  description?: string;
  uploaded_by: number;
}

export class DocumentRepository {
  async create(data: CreateDocumentData): Promise<Document> {
    const result = await pool.query(
      `INSERT INTO documents
        (member_id, file_name, original_name, file_path, file_size, file_type, category, description, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        data.member_id,
        data.file_name,
        data.original_name,
        data.file_path,
        data.file_size,
        data.file_type,
        data.category,
        data.description || null,
        data.uploaded_by,
      ]
    );

    return result.rows[0];
  }

  async findById(id: number): Promise<Document | null> {
    const result = await pool.query(
      'SELECT * FROM documents WHERE id = $1',
      [id]
    );

    return result.rows[0] || null;
  }

  async findByMemberId(memberId: number): Promise<Document[]> {
    const result = await pool.query(
      `SELECT * FROM documents
       WHERE member_id = $1
       ORDER BY uploaded_at DESC`,
      [memberId]
    );

    return result.rows;
  }

  async findByMemberIdAndCategory(
    memberId: number,
    category: DocumentCategory
  ): Promise<Document[]> {
    const result = await pool.query(
      `SELECT * FROM documents
       WHERE member_id = $1 AND category = $2
       ORDER BY uploaded_at DESC`,
      [memberId, category]
    );

    return result.rows;
  }

  async findAll(): Promise<Document[]> {
    const result = await pool.query(
      'SELECT * FROM documents ORDER BY uploaded_at DESC'
    );

    return result.rows;
  }

  async delete(id: number): Promise<void> {
    await pool.query('DELETE FROM documents WHERE id = $1', [id]);
  }

  async updateDescription(id: number, description: string): Promise<Document> {
    const result = await pool.query(
      `UPDATE documents
       SET description = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [description, id]
    );

    return result.rows[0];
  }

  async countByMemberId(memberId: number): Promise<number> {
    const result = await pool.query(
      'SELECT COUNT(*) as count FROM documents WHERE member_id = $1',
      [memberId]
    );

    return parseInt(result.rows[0].count);
  }

  async getTotalSizeByMemberId(memberId: number): Promise<number> {
    const result = await pool.query(
      'SELECT SUM(file_size) as total_size FROM documents WHERE member_id = $1',
      [memberId]
    );

    return parseInt(result.rows[0].total_size || '0');
  }
}
