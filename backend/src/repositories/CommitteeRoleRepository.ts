import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';

type Db = Pool | PoolClient;

/**
 * A committee role as stored. The key is stable (committee_members.role holds it) and the code may
 * compare it; the label is editable and only for people to read. A role gives no access.
 */
export interface CommitteeRoleRow {
  key: string;
  label: string;
  sort_order: number;
  /** Committee members holding it, in any committee */
  member_count: number;
}

const COLUMNS = `r.key, r.label, r.sort_order,
  (SELECT COUNT(*)::int FROM committee_members cm WHERE cm.role = r.key) AS member_count`;

export class CommitteeRoleRepository {
  async list(db: Db = pool): Promise<CommitteeRoleRow[]> {
    const result = await db.query(`SELECT ${COLUMNS} FROM committee_roles r ORDER BY r.sort_order, LOWER(r.label)`);
    return result.rows;
  }

  async findByKey(key: string, db: Db = pool): Promise<CommitteeRoleRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM committee_roles r WHERE r.key = $1`, [key]);
    return result.rows[0] ?? null;
  }

  async findByLabelIgnoringCase(label: string, db: Db = pool): Promise<CommitteeRoleRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM committee_roles r WHERE LOWER(r.label) = LOWER($1)`, [label]);
    return result.rows[0] ?? null;
  }

  async keyExists(key: string, db: Db = pool): Promise<boolean> {
    const result = await db.query('SELECT 1 FROM committee_roles WHERE key = $1', [key]);
    return (result.rowCount ?? 0) > 0;
  }

  async nextSortOrder(db: Db = pool): Promise<number> {
    const result = await db.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM committee_roles');
    return result.rows[0].next;
  }

  async create(key: string, label: string, sortOrder: number, db: Db = pool): Promise<CommitteeRoleRow> {
    await db.query('INSERT INTO committee_roles (key, label, sort_order) VALUES ($1, $2, $3)', [key, label, sortOrder]);
    return (await this.findByKey(key, db))!;
  }

  /** Only the label and the order change: the key stays, so members keep their role */
  async update(key: string, label: string, sortOrder: number, db: Db = pool): Promise<CommitteeRoleRow | null> {
    const result = await db.query(
      'UPDATE committee_roles SET label = $2, sort_order = $3 WHERE key = $1 RETURNING key', [key, label, sortOrder]);
    return result.rows[0] ? this.findByKey(key, db) : null;
  }

  async delete(key: string, db: Db = pool): Promise<void> {
    await db.query('DELETE FROM committee_roles WHERE key = $1', [key]);
  }
}
