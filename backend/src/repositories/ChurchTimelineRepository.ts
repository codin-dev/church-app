import { pool } from '../config/database';
import type { TimelineAccess, TimelineBucket, TimelineEntry } from '../types/churchTimeline';
import { TIMELINE_BUCKETS, TIMELINE_COLUMNS, TIMELINE_ENTRIES } from './churchTimelineQuery';

const UNDATED_PAGE_SIZE = 50;

export class ChurchTimelineRepository {
  async years(asOf: string, access: TimelineAccess) {
    const { rows } = await pool.query<{ buckets: TimelineBucket[] }>(`
      ${TIMELINE_ENTRIES}
      SELECT (${TIMELINE_BUCKETS}) AS buckets
    `, [asOf, access.membership, access.eventRegister]);
    return rows[0].buckets;
  }

  async year(asOf: string, access: TimelineAccess, year: number) {
    const { rows } = await pool.query<{ buckets: TimelineBucket[]; entries: TimelineEntry[] }>(`
      ${TIMELINE_ENTRIES}, selected_year AS (
        SELECT ${TIMELINE_COLUMNS}
        FROM timeline
        WHERE date >= make_date($4, 1, 1) AND date < make_date($4 + 1, 1, 1)
      )
      SELECT (${TIMELINE_BUCKETS}) AS buckets,
        coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY date, key) FROM selected_year e), '[]'::jsonb) AS entries
    `, [asOf, access.membership, access.eventRegister, year]);
    return rows[0];
  }

  async undated(asOf: string, access: TimelineAccess, page: number) {
    const { rows } = await pool.query<{ entries: TimelineEntry[]; total: number }>(`
      ${TIMELINE_ENTRIES}, selected_page AS (
        SELECT ${TIMELINE_COLUMNS}
        FROM timeline WHERE date IS NULL
        ORDER BY member_id, key
        LIMIT $4 OFFSET $5
      )
      SELECT (SELECT count(*)::int FROM timeline WHERE date IS NULL) AS total,
        coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY "memberId", key) FROM selected_page e), '[]'::jsonb) AS entries
    `, [asOf, access.membership, access.eventRegister, UNDATED_PAGE_SIZE, (page - 1) * UNDATED_PAGE_SIZE]);
    return { ...rows[0], page, pageSize: UNDATED_PAGE_SIZE };
  }
}
