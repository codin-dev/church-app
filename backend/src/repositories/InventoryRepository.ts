import { pool } from '../config/database';
import { Logger } from '../utils/logger';
import { buildDiacriticRegex } from '../utils/stringUtils';

const logger = new Logger('InventoryRepository');

export type InventoryCategory =
  | 'furniture'
  | 'electronics'
  | 'musical_instruments'
  | 'kitchen'
  | 'office'
  | 'sound_light'
  | 'decoration'
  | 'books'
  | 'other';

export type InventoryStatus =
  | 'active'
  | 'stored'
  | 'defective'
  | 'sold'
  | 'donated'
  | 'lost'
  | 'written_off';

export type InventoryCondition = 'new' | 'good' | 'fair' | 'poor' | 'broken';

export interface InventoryItem {
  id: number;
  inventory_number: string;
  name: string;
  category: InventoryCategory;
  purchase_price: number | null;
  estimated_value: number | null;
  purchase_date: Date | null;
  condition: InventoryCondition;
  status: InventoryStatus;
  location: string | null;
  description: string | null;
  notes: string | null;
  image_path: string | null;
  document_path: string | null;
  created_by: number | null;
  created_at: Date;
  updated_by: number | null;
  updated_at: Date | null;
  deleted: boolean;
  deleted_at: Date | null;
  deleted_by: number | null;
}

export interface CreateInventoryItemData {
  inventory_number?: string; // Optional - auto-generated if not provided
  name: string;
  category: InventoryCategory;
  purchase_price?: number;
  estimated_value?: number;
  purchase_date?: Date | string;
  condition?: InventoryCondition;
  status?: InventoryStatus;
  location?: string;
  description?: string;
  notes?: string;
  image_path?: string;
  document_path?: string;
  created_by: number;
}

export interface UpdateInventoryItemData {
  name?: string;
  category?: InventoryCategory;
  purchase_price?: number;
  estimated_value?: number;
  purchase_date?: Date | string;
  condition?: InventoryCondition;
  status?: InventoryStatus;
  location?: string;
  description?: string;
  notes?: string;
  image_path?: string;
  document_path?: string;
  updated_by: number;
}

/** The columns an update may change; the order is the order of the SET clause */
const UPDATABLE_COLUMNS = [
  'name', 'category', 'purchase_price', 'estimated_value', 'purchase_date', 'condition', 'status',
  'location', 'description', 'notes', 'image_path', 'document_path',
] as const satisfies ReadonlyArray<Exclude<keyof UpdateInventoryItemData, 'updated_by'>>;

export interface InventoryStatusHistory {
  id: number;
  inventory_item_id: number;
  old_status: InventoryStatus | null;
  new_status: InventoryStatus;
  changed_by: number;
  changed_at: Date;
  notes: string | null;
}

export interface InventoryStats {
  total_items: number;
  total_value: number;
  by_category: { category: string; count: number; total_value: number }[];
  by_status: { status: string; count: number }[];
  by_condition: { condition: string; count: number }[];
}

export class InventoryRepository {
  async findAll(params: {
    page?: number;
    limit?: number;
    search?: string;
    category?: InventoryCategory;
    status?: InventoryStatus;
    condition?: InventoryCondition;
    sortField?: string;
    sortDirection?: 'asc' | 'desc';
  }): Promise<{ items: InventoryItem[]; total: number }> {
    const {
      page = 1,
      limit = 20,
      search = '',
      category,
      status,
      condition,
      sortField = 'created_at',
      sortDirection = 'desc',
    } = params;

    const offset = (page - 1) * limit;
    const conditions: string[] = ['deleted = false'];
    const values: any[] = [];
    let paramIndex = 1;

    if (search) {
      const regexPattern = buildDiacriticRegex(search);
      conditions.push(
        `(name ~* $${paramIndex} OR inventory_number ~* $${paramIndex} OR description ~* $${paramIndex})`
      );
      values.push(regexPattern);
      paramIndex++;
    }

    if (category) {
      conditions.push(`category = $${paramIndex}`);
      values.push(category);
      paramIndex++;
    }

    if (status) {
      conditions.push(`status = $${paramIndex}`);
      values.push(status);
      paramIndex++;
    }

    if (condition) {
      conditions.push(`condition = $${paramIndex}`);
      values.push(condition);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Validate sort field to prevent SQL injection
    const allowedSortFields = [
      'inventory_number',
      'name',
      'category',
      'status',
      'condition',
      'purchase_date',
      'estimated_value',
      'created_at',
    ];
    const validSortField = allowedSortFields.includes(sortField) ? sortField : 'created_at';
    const validSortDirection = sortDirection === 'asc' ? 'ASC' : 'DESC';

    // Get total count
    const countResult = await pool.query(
      `SELECT COUNT(*) as total FROM inventory_items ${whereClause}`,
      values
    );
    const total = parseInt(countResult.rows[0].total, 10);

    // Get paginated items
    const result = await pool.query(
      `SELECT * FROM inventory_items
       ${whereClause}
       ORDER BY ${validSortField} ${validSortDirection}
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      [...values, limit, offset]
    );

    return {
      items: result.rows,
      total,
    };
  }

  async findById(id: number): Promise<InventoryItem | null> {
    const result = await pool.query(
      'SELECT * FROM inventory_items WHERE id = $1 AND deleted = false',
      [id]
    );

    return result.rows[0] || null;
  }

  async findByInventoryNumber(inventoryNumber: string): Promise<InventoryItem | null> {
    const result = await pool.query(
      'SELECT * FROM inventory_items WHERE inventory_number = $1 AND deleted = false',
      [inventoryNumber]
    );

    return result.rows[0] || null;
  }

  async create(data: CreateInventoryItemData): Promise<InventoryItem> {
    const {
      inventory_number,
      name,
      category,
      purchase_price,
      estimated_value,
      purchase_date,
      condition = 'good',
      status = 'active',
      location,
      description,
      notes,
      image_path,
      document_path,
      created_by,
    } = data;

    const result = await pool.query(
      `INSERT INTO inventory_items (
        inventory_number, name, category, purchase_price, estimated_value, purchase_date,
        condition, status, location, description, notes, image_path, document_path, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        inventory_number || null, // Will be auto-generated if null
        name,
        category,
        purchase_price || null,
        estimated_value || null,
        purchase_date || null,
        condition,
        status,
        location || null,
        description || null,
        notes || null,
        image_path || null,
        document_path || null,
        created_by,
      ]
    );

    logger.info('Inventory item created', { id: result.rows[0].id, name });

    return result.rows[0];
  }

  async update(id: number, data: UpdateInventoryItemData): Promise<InventoryItem> {
    const item = await this.findById(id);
    if (!item) {
      throw new Error('Inventory item not found');
    }

    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    // Only known columns: the keys of `data` come from the request body
    for (const column of UPDATABLE_COLUMNS) {
      const value = data[column];
      if (value !== undefined) {
        fields.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    fields.push(`updated_by = $${paramIndex}`);
    values.push(data.updated_by);
    paramIndex++;

    values.push(id);

    const result = await pool.query(
      `UPDATE inventory_items
       SET ${fields.join(', ')}
       WHERE id = $${paramIndex} AND deleted = false
       RETURNING *`,
      values
    );

    logger.info('Inventory item updated', { id, updated_by: data.updated_by });

    return result.rows[0];
  }

  async delete(id: number, deletedBy: number): Promise<void> {
    await pool.query(
      `UPDATE inventory_items
       SET deleted = true, deleted_at = CURRENT_TIMESTAMP, deleted_by = $1
       WHERE id = $2`,
      [deletedBy, id]
    );

    logger.info('Inventory item deleted', { id, deleted_by: deletedBy });
  }

  async getStatusHistory(itemId: number): Promise<InventoryStatusHistory[]> {
    const result = await pool.query(
      `SELECT * FROM inventory_status_history
       WHERE inventory_item_id = $1
       ORDER BY changed_at DESC`,
      [itemId]
    );

    return result.rows;
  }

  async getStats(): Promise<InventoryStats> {
    // Total items and value
    const totalResult = await pool.query(
      `SELECT
        COUNT(*) as total_items,
        COALESCE(SUM(estimated_value), 0) as total_value
       FROM inventory_items
       WHERE deleted = false`
    );

    // By category
    const byCategoryResult = await pool.query(
      `SELECT
        category,
        COUNT(*) as count,
        COALESCE(SUM(estimated_value), 0) as total_value
       FROM inventory_items
       WHERE deleted = false
       GROUP BY category
       ORDER BY count DESC`
    );

    // By status
    const byStatusResult = await pool.query(
      `SELECT
        status,
        COUNT(*) as count
       FROM inventory_items
       WHERE deleted = false
       GROUP BY status
       ORDER BY count DESC`
    );

    // By condition
    const byConditionResult = await pool.query(
      `SELECT
        condition,
        COUNT(*) as count
       FROM inventory_items
       WHERE deleted = false
       GROUP BY condition
       ORDER BY count DESC`
    );

    return {
      total_items: parseInt(totalResult.rows[0].total_items, 10),
      total_value: parseFloat(totalResult.rows[0].total_value),
      by_category: byCategoryResult.rows.map(row => ({
        category: row.category,
        count: parseInt(row.count, 10),
        total_value: parseFloat(row.total_value),
      })),
      by_status: byStatusResult.rows.map(row => ({
        status: row.status,
        count: parseInt(row.count, 10),
      })),
      by_condition: byConditionResult.rows.map(row => ({
        condition: row.condition,
        count: parseInt(row.count, 10),
      })),
    };
  }

  async exportAll(): Promise<InventoryItem[]> {
    const result = await pool.query(
      `SELECT * FROM inventory_items
       WHERE deleted = false
       ORDER BY inventory_number ASC`
    );

    return result.rows;
  }
}
