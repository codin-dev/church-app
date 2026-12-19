import { pool } from '../config/database';
import { CHURCH_MAP_LOCATION_KEY, DENSITY_SCALE, type CommunityMapFilters, type DensityCell, type MapCoordinates } from '../types/communityMap';
import { buildDiacriticRegex } from '../utils/stringUtils';

const currentMembers = `
  FROM members m
  LEFT JOIN member_locations l ON l.member_id = m.id
  WHERE NOT m.deleted AND m.member_status = 'active'`;

export class CommunityMapRepository {
  // Fixed cells prevent clients from moving boundaries to isolate an individual.
  // Never send a centroid computed from actual positions or a total including hidden cells.
  async cells(minimumAddresses: number) {
    const { rows } = await pool.query(`
      SELECT floor(l.latitude * 50)::int AS y, floor(l.longitude * 50)::int AS x,
             count(*)::int AS count
      ${currentMembers}
        AND l.precision_level IN ('confirmed', 'house')
        AND nullif(trim(m.address_city), '') IS NOT NULL
        AND nullif(trim(m.address_street), '') IS NOT NULL
        AND nullif(trim(m.address_street_no), '') IS NOT NULL
      GROUP BY 1, 2
      HAVING count(DISTINCT (lower(trim(m.address_city)), lower(trim(m.address_street)),
                             lower(trim(m.address_street_no)))) >= $1
         AND count(DISTINCT (l.latitude, l.longitude)) >= $1
      ORDER BY 1, 2`, [minimumAddresses]);
    return rows;
  }

  async directory(filters: CommunityMapFilters, selectedId?: number, cell?: DensityCell) {
    // Only the requested point needs names. Other rows let the service detect
    // incomplete unit information and conflicting positions across the directory.
    const { rows } = await pool.query(`
      SELECT m.id, m.address_city, m.address_street, m.address_street_no,
             m.address_block_no, m.address_stairway, m.address_floor, m.address_appartment_no,
             l.latitude, l.longitude, l.precision_level,
             CASE WHEN (l.latitude, l.longitude) = (
               SELECT latitude, longitude FROM member_locations WHERE member_id = $1
             ) OR (floor(l.longitude * ${DENSITY_SCALE}) = $8::int
               AND floor(l.latitude * ${DENSITY_SCALE}) = $9::int)
               THEN m.full_name END AS full_name,
             ( ($2::int IS NULL OR extract(year FROM age(current_date, m.birth_date)) >= $2)
               AND ($3::int IS NULL OR extract(year FROM age(current_date, m.birth_date)) <= $3)
               AND ($4::text IS NULL OR m.gender = $4)
               AND ($5::boolean IS NULL OR m.is_registered_member = $5)
               AND ($6::text IS NULL OR lower(btrim(m.address_city)) = lower($6))
               AND ($7::int IS NULL OR EXISTS (
                 SELECT 1 FROM member_tag_assignments a WHERE a.member_id = m.id AND a.tag_id = $7
               ))
             ) AS matches
      ${currentMembers} ORDER BY m.id`, [
      selectedId ?? null, filters.minAge ?? null, filters.maxAge ?? null, filters.gender ?? null,
      filters.membership ? filters.membership === 'registered' : null,
      filters.locality ?? null, filters.tagId ?? null, cell?.x ?? null, cell?.y ?? null,
    ]);
    return rows;
  }

  async nearbyDirectory() {
    const { rows } = await pool.query<{
      id: number;
      full_name: string;
      latitude: number | null;
      longitude: number | null;
      precision_level: string | null;
    }>(`
      SELECT m.id, m.full_name, l.latitude, l.longitude, l.precision_level
      ${currentMembers}`);
    return rows;
  }

  async churchLocation(): Promise<MapCoordinates | null> {
    const { rows } = await pool.query<{ setting_value: string | null }>(
      'SELECT setting_value FROM church_settings WHERE setting_key = $1', [CHURCH_MAP_LOCATION_KEY],
    );
    const value = rows[0]?.setting_value;
    if (!value) return null;
    try {
      const point = JSON.parse(value);
      return point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
        && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180
        ? { latitude: point.latitude, longitude: point.longitude } : null;
    } catch {
      return null;
    }
  }

  async confirmChurchLocation(point: MapCoordinates, userId: number) {
    await pool.query(`
      WITH saved AS (
        INSERT INTO church_settings (setting_key, setting_value, updated_by)
        VALUES ($1, $2, $3)
        ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value,
          updated_by = EXCLUDED.updated_by, updated_at = now()
        RETURNING id
      )
      SELECT pg_notify('community_map_changed', '') FROM saved`, [CHURCH_MAP_LOCATION_KEY, JSON.stringify(point), userId]);
  }

  async tagOptions() {
    const { rows } = await pool.query<{ id: number; name: string }>(
      'SELECT id, name FROM member_tags ORDER BY lower(name), id',
    );
    return rows;
  }

  async pins() {
    const { rows } = await pool.query(`
      SELECT m.id, l.latitude, l.longitude, l.precision_level
      ${currentMembers} AND l.precision_level IN ('confirmed', 'house')
      ORDER BY m.id`);
    return rows;
  }

  async search(name: string) {
    const { rows } = await pool.query(`
      SELECT m.id, m.full_name, m.address_city, m.address_street, m.address_street_no,
             m.address_block_no, m.address_stairway, m.address_floor, m.address_appartment_no, l.precision_level
      ${currentMembers} AND m.full_name ~* $1
      ORDER BY m.full_name, m.id LIMIT 30`, [buildDiacriticRegex(name)]);
    return rows;
  }
}
