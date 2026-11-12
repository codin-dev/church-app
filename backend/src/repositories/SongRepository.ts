import { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';
import { buildDiacriticRegex } from '../utils/stringUtils';
import { sortColumn, sortDirection as pickDirection } from '../utils/sqlSort';

/** What the songs list may be sorted by */
const SONG_SORT_COLUMNS: Record<string, string> = {
  title: 's.title', number: 's.number', author: 's.author', category_name: 'sc.name',
  created_at: 's.created_at', updated_at: 's.updated_at',
};

export interface Song {
  id: number;
  title: string;
  number: string | null;
  original_key: string | null;
  tempo: string | null;
  time_signature: string | null;
  chordpro_source?: string | null;
  category_id: number | null;
  category_name?: string;
  notes: string | null;
  author: string | null;
  copyright: string | null;
  created_by: number | null;
  created_by_name?: string;
  created_at: Date;
  updated_by: number | null;
  updated_at: Date;
  deleted: boolean;
  deleted_at: Date | null;
  deleted_by: number | null;
}

export interface SongCategory {
  id: number;
  name: string;
  is_predefined: boolean;
  created_at: Date;
  created_by: number | null;
}

export interface CreateSongData {
  title: string;
  number?: string;
  original_key?: string;
  tempo?: string;
  time_signature?: string;
  chordpro_source: string;
  category_id?: number;
  notes?: string;
  author?: string;
  copyright?: string;
  created_by: number;
}

export interface UpdateSongData {
  title?: string;
  number?: string;
  original_key?: string;
  tempo?: string;
  time_signature?: string;
  chordpro_source?: string;
  category_id?: number;
  notes?: string;
  author?: string;
  copyright?: string;
  updated_by?: number;
}

export interface SongFilters {
  page: number;
  limit: number;
  search?: string;
  category_id?: number;
  original_key?: string;
  has_chords?: boolean;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
}

export class SongRepository {
  private pool: Pool;

  constructor() {
    this.pool = pool;
  }

  /**
   * Get all songs with optional filtering and pagination
   */
  async getAll(filters: SongFilters): Promise<{ items: Song[]; total: number }> {
    const {
      page = 1,
      limit = 20,
      search = '',
      category_id,
      original_key,
      has_chords,
      sortField = 'created_at',
      sortDirection = 'desc',
    } = filters;

    const offset = (page - 1) * limit;
    const conditions: string[] = ['s.deleted = false'];
    const params: any[] = [];
    let paramIndex = 1;

    // Search by title, number, author, or chordpro source
    if (search) {
      const regexPattern = buildDiacriticRegex(search);
      conditions.push(`(
        s.title ~* $${paramIndex} OR
        s.number ~* $${paramIndex} OR
        s.author ~* $${paramIndex} OR
        s.chordpro_source ~* $${paramIndex}
      )`);
      params.push(regexPattern); // ~* finds matches anywhere in string
      paramIndex++;
    }

    if (category_id) {
      conditions.push(`s.category_id = $${paramIndex}`);
      params.push(category_id);
      paramIndex++;
    }

    if (original_key) {
      conditions.push(`s.original_key = $${paramIndex}`);
      params.push(original_key);
      paramIndex++;
    }

    // Filter by chords presence
    if (has_chords !== undefined) {
      if (has_chords) {
        // Has chords: at least 2 occurrences of '[' and ']'
        conditions.push(`(
          LENGTH(s.chordpro_source) - LENGTH(REPLACE(s.chordpro_source, '[', '')) > 1 AND
          LENGTH(s.chordpro_source) - LENGTH(REPLACE(s.chordpro_source, ']', '')) > 1
        )`);
      } else {
        // No chords: less than 2 occurrences of '[' or ']'
        conditions.push(`(
          s.chordpro_source IS NULL OR
          LENGTH(s.chordpro_source) - LENGTH(REPLACE(s.chordpro_source, '[', '')) <= 1 OR
          LENGTH(s.chordpro_source) - LENGTH(REPLACE(s.chordpro_source, ']', '')) <= 1
        )`);
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Get total count
    const countQuery = `
      SELECT COUNT(*)
      FROM songs s
      ${whereClause}
    `;
    const countResult = await this.pool.query(countQuery, params);
    const total = parseInt(countResult.rows[0].count, 10);

    // Determine the correct column for sorting
    const orderByColumn = sortColumn(sortField, SONG_SORT_COLUMNS, 's.created_at');
    const orderDirection = pickDirection(sortDirection, 'DESC');

    // Get paginated results
    const query = `
      SELECT
        s.*,
        sc.name as category_name,
        COALESCE(m.full_name, u.email) as created_by_name
      FROM songs s
      LEFT JOIN song_categories sc ON s.category_id = sc.id
      LEFT JOIN users u ON s.created_by = u.id
      LEFT JOIN members m ON u.member_id = m.id
      ${whereClause}
      ORDER BY ${orderByColumn} ${orderDirection}
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    params.push(limit, offset);

    const result = await this.pool.query(query, params);

    return {
      items: result.rows,
      total,
    };
  }

  /**
   * Get song by ID
   */
  async getById(id: number): Promise<Song | null> {
    const query = `
      SELECT
        s.*,
        sc.name as category_name,
        COALESCE(m.full_name, u.email) as created_by_name
      FROM songs s
      LEFT JOIN song_categories sc ON s.category_id = sc.id
      LEFT JOIN users u ON s.created_by = u.id
      LEFT JOIN members m ON u.member_id = m.id
      WHERE s.id = $1 AND s.deleted = false
    `;
    const result = await this.pool.query(query, [id]);
    return result.rows[0] || null;
  }

  /**
   * Create new song
   */
  /** Writes take the caller's transaction (see withAuditActor) so the audit trigger knows who acted. */
  async create(data: CreateSongData, db: PoolClient): Promise<Song> {
    const query = `
      INSERT INTO songs (
        title,
        number,
        original_key,
        tempo,
        time_signature,
        chordpro_source,
        category_id,
        notes,
        author,
        copyright,
        created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *
    `;
    const values = [
      data.title,
      data.number || null,
      data.original_key || null,
      data.tempo || null,
      data.time_signature || null,
      data.chordpro_source,
      data.category_id || null,
      data.notes || null,
      data.author || null,
      data.copyright || null,
      data.created_by,
    ];

    const result = await db.query(query, values);
    return result.rows[0];
  }

  /**
   * Update song
   */
  async update(id: number, data: UpdateSongData, db: PoolClient): Promise<Song | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    // Build dynamic update query
    if (data.title !== undefined) {
      fields.push(`title = $${paramIndex++}`);
      values.push(data.title);
    }
    if (data.number !== undefined) {
      fields.push(`number = $${paramIndex++}`);
      values.push(data.number || null);
    }
    if (data.original_key !== undefined) {
      fields.push(`original_key = $${paramIndex++}`);
      values.push(data.original_key || null);
    }
    if (data.tempo !== undefined) {
      fields.push(`tempo = $${paramIndex++}`);
      values.push(data.tempo || null);
    }
    if (data.time_signature !== undefined) {
      fields.push(`time_signature = $${paramIndex++}`);
      values.push(data.time_signature || null);
    }
    if (data.chordpro_source !== undefined) {
      fields.push(`chordpro_source = $${paramIndex++}`);
      values.push(data.chordpro_source || null);
    }
    if (data.category_id !== undefined) {
      fields.push(`category_id = $${paramIndex++}`);
      values.push(data.category_id || null);
    }
    if (data.notes !== undefined) {
      fields.push(`notes = $${paramIndex++}`);
      values.push(data.notes || null);
    }
    if (data.author !== undefined) {
      fields.push(`author = $${paramIndex++}`);
      values.push(data.author || null);
    }
    if (data.copyright !== undefined) {
      fields.push(`copyright = $${paramIndex++}`);
      values.push(data.copyright || null);
    }

    fields.push(`updated_by = $${paramIndex++}`);
    values.push(data.updated_by);

    if (fields.length === 0) {
      return this.getById(id);
    }

    values.push(id);
    const query = `
      UPDATE songs
      SET ${fields.join(', ')}
      WHERE id = $${paramIndex} AND deleted = false
      RETURNING *
    `;

    const result = await db.query(query, values);
    return result.rows[0] || null;
  }

  /**
   * Delete song (soft delete)
   */
  async delete(id: number, userId: number, db: PoolClient): Promise<boolean> {
    const query = `
      UPDATE songs
      SET
        deleted = true,
        deleted_at = NOW(),
        deleted_by = $1
      WHERE id = $2 AND deleted = false
      RETURNING id
    `;
    const result = await db.query(query, [userId, id]);
    return result.rowCount !== null && result.rowCount > 0;
  }

  /**
   * Get all unique keys used in songs
   */
  async getUniqueKeys(): Promise<string[]> {
    const query = `
      SELECT DISTINCT original_key
      FROM songs
      WHERE deleted = false AND original_key IS NOT NULL
      ORDER BY original_key
    `;
    const result = await this.pool.query(query);
    return result.rows.map(row => row.original_key);
  }

  /**
   * Get song statistics
   */
  async getStats(): Promise<{
    total: number;
    by_category: { category: string; count: number }[];
    by_key: { key: string; count: number }[];
  }> {
    // Total songs
    const totalQuery = `
      SELECT COUNT(*) as count
      FROM songs
      WHERE deleted = false
    `;
    const totalResult = await this.pool.query(totalQuery);
    const total = parseInt(totalResult.rows[0].count, 10);

    // By category
    const categoryQuery = `
      SELECT
        COALESCE(sc.name, 'Fără categorie') as category,
        COUNT(*) as count
      FROM songs s
      LEFT JOIN song_categories sc ON s.category_id = sc.id
      WHERE s.deleted = false
      GROUP BY sc.name
      ORDER BY count DESC
    `;
    const categoryResult = await this.pool.query(categoryQuery);
    const by_category = categoryResult.rows.map(row => ({
      category: row.category,
      count: parseInt(row.count, 10),
    }));

    // By key
    const keyQuery = `
      SELECT
        original_key as key,
        COUNT(*) as count
      FROM songs
      WHERE deleted = false AND original_key IS NOT NULL
      GROUP BY original_key
      ORDER BY count DESC
    `;
    const keyResult = await this.pool.query(keyQuery);
    const by_key = keyResult.rows.map(row => ({
      key: row.key,
      count: parseInt(row.count, 10),
    }));

    return { total, by_category, by_key };
  }

  // === Song Categories ===

  /**
   * Get all categories
   */
  async getAllCategories(): Promise<SongCategory[]> {
    const query = `
      SELECT *
      FROM song_categories
      ORDER BY is_predefined DESC, name ASC
    `;
    const result = await this.pool.query(query);
    return result.rows;
  }

  /**
   * Get category by ID
   */
  async getCategoryById(id: number): Promise<SongCategory | null> {
    const query = `
      SELECT *
      FROM song_categories
      WHERE id = $1
    `;
    const result = await this.pool.query(query, [id]);
    return result.rows[0] || null;
  }

  /**
   * Create new category
   */
  async createCategory(name: string, userId: number, db: PoolClient): Promise<SongCategory> {
    const query = `
      INSERT INTO song_categories (name, is_predefined, created_by)
      VALUES ($1, false, $2)
      RETURNING *
    `;
    const result = await db.query(query, [name, userId]);
    return result.rows[0];
  }

  /**
   * Update category
   */
  async updateCategory(id: number, name: string, db: PoolClient): Promise<SongCategory | null> {
    const query = `
      UPDATE song_categories
      SET name = $1
      WHERE id = $2
      RETURNING *
    `;
    const result = await db.query(query, [name, id]);
    return result.rows[0] || null;
  }

  /**
   * Delete category (only custom categories)
   */
  async deleteCategory(id: number, db: PoolClient): Promise<boolean> {
    // Only allow deleting custom categories
    const query = `
      DELETE FROM song_categories
      WHERE id = $1 AND is_predefined = false
      RETURNING id
    `;
    const result = await db.query(query, [id]);
    return result.rowCount !== null && result.rowCount > 0;
  }
}
