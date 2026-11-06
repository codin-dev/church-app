import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';

type Db = Pool | PoolClient;

/**
 * A servant type as stored. The code checks the three capabilities, never the name:
 * the church renames and adds types, members.church_position follows the name (ON UPDATE CASCADE).
 */
export interface ServantTypeRow {
  id: number;
  name: string;
  sort_order: number;
  leads_church: boolean;
  signs_documents: boolean;
  requires_male: boolean;
  /** Active registered members holding it: the ones the servants list shows. Others do not block deleting the type */
  member_count: number;
}

export interface ServantTypeValues {
  name: string;
  sortOrder: number;
  leadsChurch: boolean;
  signsDocuments: boolean;
  requiresMale: boolean;
}

const COLUMNS = `t.id, t.name, t.sort_order, t.leads_church, t.signs_documents, t.requires_male,
  (SELECT COUNT(*)::int FROM members m
    WHERE m.church_position = t.name AND m.deleted = false AND m.is_registered_member = true) AS member_count`;

export class ServantTypeRepository {
  async list(db: Db = pool): Promise<ServantTypeRow[]> {
    const result = await db.query(`SELECT ${COLUMNS} FROM servant_types t ORDER BY t.sort_order, LOWER(t.name)`);
    return result.rows;
  }

  async findById(id: number, db: Db = pool): Promise<ServantTypeRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM servant_types t WHERE t.id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  /** By the exact name members.church_position stores */
  async findByName(name: string, db: Db = pool): Promise<ServantTypeRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM servant_types t WHERE t.name = $1`, [name]);
    return result.rows[0] ?? null;
  }

  async findByNameIgnoringCase(name: string, db: Db = pool): Promise<ServantTypeRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM servant_types t WHERE LOWER(t.name) = LOWER($1)`, [name]);
    return result.rows[0] ?? null;
  }

  /** The type of the member's position, if the member has one */
  async findByMemberId(memberId: number, db: Db = pool): Promise<ServantTypeRow | null> {
    const result = await db.query(
      `SELECT ${COLUMNS} FROM servant_types t JOIN members m ON m.church_position = t.name WHERE m.id = $1`,
      [memberId]
    );
    return result.rows[0] ?? null;
  }

  /** Types that can be the main pastor (they lead the church and sign documents), in display order: names for messages */
  async seniorTypeNames(db: Db = pool): Promise<string[]> {
    const result = await db.query(
      'SELECT name FROM servant_types WHERE leads_church AND signs_documents ORDER BY sort_order, LOWER(name)');
    return result.rows.map(r => r.name);
  }

  /** Whether a member may be picked as the main pastor: registered, active, and of a type that leads and signs */
  async memberCanBeSenior(memberId: number, db: Db = pool): Promise<boolean> {
    const result = await db.query(
      `SELECT 1 FROM members m JOIN servant_types t ON t.name = m.church_position
       WHERE m.id = $1 AND m.deleted = false AND m.is_registered_member = true AND t.leads_church AND t.signs_documents`,
      [memberId]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async nextSortOrder(db: Db = pool): Promise<number> {
    const result = await db.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM servant_types');
    return result.rows[0].next;
  }

  async create(v: ServantTypeValues, db: Db = pool): Promise<ServantTypeRow> {
    const result = await db.query(
      `INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [v.name, v.sortOrder, v.leadsChurch, v.signsDocuments, v.requiresMale]
    );
    return (await this.findById(result.rows[0].id, db))!;
  }

  /** A new name is carried to every member holding the type by the foreign key */
  async update(id: number, v: ServantTypeValues, db: Db = pool): Promise<ServantTypeRow | null> {
    const result = await db.query(
      `UPDATE servant_types
       SET name = $2, sort_order = $3, leads_church = $4, signs_documents = $5, requires_male = $6
       WHERE id = $1 RETURNING id`,
      [id, v.name, v.sortOrder, v.leadsChurch, v.signsDocuments, v.requiresMale]
    );
    return result.rows[0] ? this.findById(id, db) : null;
  }

  /** Takes the position off the members still holding it (deleted or not registered ones); the caller deletes the type next */
  async clearPosition(name: string, db: Db = pool): Promise<void> {
    await db.query('UPDATE members SET church_position = NULL WHERE church_position = $1', [name]);
  }

  async delete(id: number, db: Db = pool): Promise<void> {
    await db.query('DELETE FROM servant_types WHERE id = $1', [id]);
  }
}
