import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';

type Db = Pool | PoolClient;

/** A tag as stored, with the number of members that have it. */
export interface MemberTagRow {
  id: number;
  name: string;
  system_key: string | null;
  member_count: number;
}

export interface TagRefRow {
  member_id: number;
  id: number;
  name: string;
}

const COLUMNS = `t.id, t.name, t.system_key,
  (SELECT COUNT(*)::int FROM member_tag_assignments a WHERE a.tag_id = t.id) AS member_count`;

export class MemberTagRepository {
  /** Built-in tags first, then by name */
  async list(db: Db = pool): Promise<MemberTagRow[]> {
    const result = await db.query(`SELECT ${COLUMNS} FROM member_tags t ORDER BY t.system_key IS NULL, LOWER(t.name)`);
    return result.rows;
  }

  async findById(id: number, db: Db = pool): Promise<MemberTagRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM member_tags t WHERE t.id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  async findByNameKey(nameKey: string, db: Db = pool): Promise<MemberTagRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM member_tags t WHERE t.name_key = $1`, [nameKey]);
    return result.rows[0] ?? null;
  }

  async findBySystemKey(systemKey: string, db: Db = pool): Promise<MemberTagRow | null> {
    const result = await db.query(`SELECT ${COLUMNS} FROM member_tags t WHERE t.system_key = $1`, [systemKey]);
    return result.rows[0] ?? null;
  }

  async create(name: string, nameKey: string, userId: number | null, db: Db): Promise<number> {
    const result = await db.query(
      `INSERT INTO member_tags (name, name_key, created_by) VALUES ($1, $2, $3) RETURNING id`,
      [name, nameKey, userId]
    );
    return result.rows[0].id;
  }

  async rename(id: number, name: string, nameKey: string, db: Db): Promise<void> {
    await db.query(`UPDATE member_tags SET name = $2, name_key = $3, updated_at = NOW() WHERE id = $1`, [id, name, nameKey]);
  }

  /** Assignments go first, while the tag still exists, so the history trigger can read its name. */
  async delete(id: number, db: Db): Promise<number> {
    const removed = await db.query(`DELETE FROM member_tag_assignments WHERE tag_id = $1`, [id]);
    await db.query(`DELETE FROM member_tags WHERE id = $1`, [id]);
    return removed.rowCount ?? 0;
  }

  async countExisting(ids: number[], db: Db = pool): Promise<number> {
    const result = await db.query(`SELECT COUNT(*)::int AS n FROM member_tags WHERE id = ANY($1::int[])`, [ids]);
    return result.rows[0].n;
  }

  async tagIdsOf(memberId: number, db: Db = pool): Promise<number[]> {
    const result = await db.query(`SELECT tag_id FROM member_tag_assignments WHERE member_id = $1`, [memberId]);
    return result.rows.map(row => row.tag_id);
  }

  async assign(memberId: number, tagIds: number[], userId: number | null, db: Db): Promise<void> {
    if (tagIds.length === 0) return;
    await db.query(
      `INSERT INTO member_tag_assignments (member_id, tag_id, assigned_by)
       SELECT $1, UNNEST($2::int[]), $3
       ON CONFLICT DO NOTHING`,
      [memberId, tagIds, userId]
    );
  }

  async unassign(memberId: number, tagIds: number[], db: Db): Promise<void> {
    if (tagIds.length === 0) return;
    await db.query(`DELETE FROM member_tag_assignments WHERE member_id = $1 AND tag_id = ANY($2::int[])`, [memberId, tagIds]);
  }

  /** Tags of the given members, each member's sorted by name */
  async tagsOfMembers(memberIds: number[], db: Db = pool): Promise<TagRefRow[]> {
    if (memberIds.length === 0) return [];
    const result = await db.query(
      `SELECT a.member_id, t.id, t.name
       FROM member_tag_assignments a JOIN member_tags t ON t.id = a.tag_id
       WHERE a.member_id = ANY($1::int[])
       ORDER BY a.member_id, LOWER(t.name)`,
      [memberIds]
    );
    return result.rows;
  }
}
