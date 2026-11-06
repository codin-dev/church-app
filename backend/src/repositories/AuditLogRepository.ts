import { pool } from '../config/database';
import { AuditRow, NameLookup } from '../audit/history';

const COLUMNS = `l.id, l.entity_type, l.entity_id, l.action, l.source, l.changes, l.tx_id, l.created_at,
       COALESCE(l.actor_name, m.full_name, u.display_name, u.email) AS actor_name`;
const ACTOR = `LEFT JOIN users u ON u.id = l.actor_user_id
       LEFT JOIN members m ON m.id = u.member_id`;

export class AuditLogRepository {
  /** The member's record and their family links, newest first; `beforeId` continues a previous page. */
  async forMember(memberId: number, limit: number, beforeId?: number): Promise<AuditRow[]> {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS}
       FROM audit_log l
       ${ACTOR}
       WHERE l.subject_member_id = $1
         AND ($3::bigint IS NULL OR l.id < $3)
       ORDER BY l.id DESC
       LIMIT $2`,
      [memberId, limit, beforeId ?? null]
    );
    return rows;
  }

  /** The family's own fields and every link in it, newest first. */
  async forFamily(familyId: number, limit: number, beforeId?: number): Promise<AuditRow[]> {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS}
       FROM audit_log l
       ${ACTOR}
       WHERE l.entity_type = 'family' AND l.entity_id = $1
         AND ($3::bigint IS NULL OR l.id < $3)
       ORDER BY l.id DESC
       LIMIT $2`,
      [familyId, limit, beforeId ?? null]
    );
    return rows;
  }

  /** A song's own fields, newest first. */
  async forSong(songId: number, limit: number, beforeId?: number): Promise<AuditRow[]> {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS}
       FROM audit_log l
       ${ACTOR}
       WHERE l.entity_type = 'song' AND l.entity_id = $1
         AND ($3::bigint IS NULL OR l.id < $3)
       ORDER BY l.id DESC
       LIMIT $2`,
      [songId, limit, beforeId ?? null]
    );
    return rows;
  }

  /** Members are only ever soft-deleted; a deleted family or category keeps its name in its own history. */
  async names(memberIds: number[], familyIds: number[], categoryIds: number[] = []): Promise<NameLookup> {
    const [members, families, categories] = await Promise.all([
      memberIds.length
        ? pool.query('SELECT id, full_name AS name FROM members WHERE id = ANY($1)', [memberIds])
        : { rows: [] },
      familyIds.length
        ? pool.query(
          `SELECT f_id.id, COALESCE(f.family_name, gone.name) AS name
           FROM unnest($1::int[]) AS f_id(id)
           LEFT JOIN families f ON f.id = f_id.id
           LEFT JOIN LATERAL (
             SELECT l.changes -> 'family_name' ->> 'from' AS name
             FROM audit_log l
             WHERE l.entity_type = 'family' AND l.entity_id = f_id.id AND l.action = 'deleted'
             ORDER BY l.id DESC LIMIT 1
           ) gone ON true`,
          [familyIds]
        )
        : { rows: [] },
      categoryIds.length
        ? pool.query(
          `SELECT c_id.id, COALESCE(c.name, gone.name) AS name
           FROM unnest($1::int[]) AS c_id(id)
           LEFT JOIN song_categories c ON c.id = c_id.id
           LEFT JOIN LATERAL (
             SELECT l.changes -> 'name' ->> 'from' AS name
             FROM audit_log l
             WHERE l.entity_type = 'song_category' AND l.entity_id = c_id.id AND l.action = 'deleted'
             ORDER BY l.id DESC LIMIT 1
           ) gone ON true`,
          [categoryIds]
        )
        : { rows: [] },
    ]);
    const toMap = (rows: { id: number; name: string | null }[]) =>
      new Map(rows.filter(r => r.name).map(r => [Number(r.id), r.name as string]));
    return { members: toMap(members.rows), families: toMap(families.rows), songCategories: toMap(categories.rows) };
  }
}
