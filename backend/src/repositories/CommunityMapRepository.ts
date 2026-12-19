import { pool } from '../config/database';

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

  async directory(selectedId?: number) {
    // Only the requested point needs names. Other rows let the service detect
    // incomplete unit information and conflicting positions across the directory.
    const { rows } = await pool.query(`
      SELECT m.id, m.address_city, m.address_street, m.address_street_no,
             m.address_block_no, m.address_stairway, m.address_floor, m.address_appartment_no,
             l.latitude, l.longitude, l.precision_level,
             CASE WHEN (l.latitude, l.longitude) = (
               SELECT latitude, longitude FROM member_locations WHERE member_id = $1
             ) THEN m.full_name END AS full_name
      ${currentMembers} ORDER BY m.id`, [selectedId ?? null]);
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
      SELECT m.id, m.full_name, l.latitude, l.longitude, l.precision_level
      ${currentMembers} AND strpos(lower(m.full_name), lower($1)) > 0
      ORDER BY m.full_name, m.id LIMIT 30`, [name]);
    return rows;
  }

  async details(id: number) {
    const { rows } = await pool.query(`
      SELECT m.id, m.full_name, m.address_city, m.address_street, m.address_street_no,
             m.address_block_no, m.address_stairway, m.address_floor, m.address_appartment_no,
             l.latitude, l.longitude, l.precision_level
      ${currentMembers} AND m.id = $1`, [id]);
    return rows[0];
  }
}
