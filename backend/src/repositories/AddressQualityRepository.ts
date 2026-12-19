import type { Source } from '../services/ExternalGeocoders';
import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import type { AddressEdit } from '../types/addressQuality';

const current = `FROM members m LEFT JOIN member_locations l ON l.member_id = m.id`;
const version = "m.xmin::text || ':' || coalesce(l.xmin::text, '-')";
const active = "NOT m.deleted AND m.member_status = 'active'";

const qualityFields = `m.id, m.full_name, m.address_city, m.address_street, m.address_street_no,
               m.address_block_no, m.address_stairway, m.address_floor, m.address_appartment_no,
               l.latitude, l.longitude, ${version} AS version,
               coalesce(l.precision_level, CASE WHEN trim(concat_ws('', m.address_city, m.address_street,
                 m.address_street_no, m.address_block_no, m.address_stairway, m.address_floor,
                 m.address_appartment_no)) = '' THEN 'missing' ELSE 'unmatched' END) AS category,
               CASE WHEN l.member_id IS NULL THEN j.state END AS job`;

export class AddressQualityRepository {
  async find(id: number) {
    const { rows } = await pool.query(`
      SELECT ${qualityFields}, l.precision_level, m.phone_number, m.email
      ${current} LEFT JOIN geocoding_jobs j ON j.member_id = m.id AND j.batch_id IS NULL
      WHERE ${active} AND m.id = $1`, [id]);
    return rows[0];
  }

  async list(search: string, category: string, offset: number, limit: number) {
    // Counts and the requested page share one snapshot, including during a geocoding batch.
    const { rows } = await pool.query(`
      WITH matches AS (
        SELECT ${qualityFields}
        ${current} LEFT JOIN geocoding_jobs j ON j.member_id = m.id AND j.batch_id IS NULL
        WHERE ${active} AND strpos(lower(concat_ws(' ', m.full_name, m.address_city,
            m.address_street, m.address_street_no)), lower($1)) > 0
      ), totals AS (SELECT category, count(*)::int AS n FROM matches GROUP BY category),
      page AS (
        SELECT * FROM matches WHERE $2 = 'all' OR category = $2
        ORDER BY full_name, id LIMIT $3 OFFSET $4
      )
      SELECT coalesce((SELECT json_object_agg(category, n) FROM totals), '{}') AS counts,
             coalesce((SELECT json_agg(page ORDER BY full_name, id) FROM page), '[]') AS items`,
      [search, category, limit, offset]);
    return rows[0];
  }

  async lock(client: PoolClient, id: number) {
    // Geocoding and address edits take the same member lock. Read the pin after waiting.
    await client.query('SELECT id FROM members WHERE id = $1 FOR UPDATE', [id]);
    const { rows } = await client.query(`
      SELECT ${version} AS version, nullif(trim(m.address_city), '') AS city, l.precision_level AS precision
      ${current} WHERE m.id = $1 AND ${active}`, [id]);
    return rows[0];
  }

  async edit(client: PoolClient, id: number, userId: number, address: AddressEdit) {
    await client.query(`
      UPDATE members SET address_city = $2, address_street = $3, address_street_no = $4,
        address_block_no = $5, address_stairway = $6, address_floor = $7, address_appartment_no = $8,
        updated_by = $9, updated_at = now() WHERE id = $1`,
    [id, address.address_city, address.address_street, address.address_street_no,
      address.address_block_no, address.address_stairway, address.address_floor, address.address_appartment_no, userId]);
  }

  async confirm(client: PoolClient, id: number, latitude: number, longitude: number, source: Source | null = null) {
    await client.query(`
      INSERT INTO member_locations (member_id, latitude, longitude, precision_level, geocoding_source)
      VALUES ($1, $2, $3, 'confirmed', coalesce($4, 'local'))
      ON CONFLICT (member_id) DO UPDATE SET latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude, precision_level = 'confirmed',
        geocoding_source = coalesce($4, member_locations.geocoding_source)`, [id, latitude, longitude, source]);
  }
}
