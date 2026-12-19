import { pool } from '../config/database';
import { CHURCH_MAP_LOCATION_KEY, type MapCoordinates } from '../types/communityMap';

export function decodeChurchPoint(value: string | null): MapCoordinates | null {
  try {
    const point = JSON.parse(value ?? 'null');
    return point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 85.051128
      && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180
      ? { latitude: point.latitude, longitude: point.longitude } : null;
  } catch {
    return null;
  }
}

export class ChurchLocationRepository {
  async read() {
    const { rows: [row] } = await pool.query<{
      address: string | null; locality: string | null; pin: string | null;
      version: string; needs_confirmation: boolean; published: boolean;
    }>(`
      SELECT version, needs_confirmation, published, address.setting_value AS address,
             locality.setting_value AS locality, pin.setting_value AS pin
      FROM church_location_publication
      LEFT JOIN church_settings address ON address.setting_key = 'church_address'
      LEFT JOIN church_settings locality ON locality.setting_key = 'church_locality'
      LEFT JOIN church_settings pin ON pin.setting_key = $1`, [CHURCH_MAP_LOCATION_KEY]);
    return {
      address: row.address?.trim() ?? '', locality: row.locality?.trim() ?? '',
      pin: decodeChurchPoint(row.pin), version: row.version,
      needsConfirmation: row.needs_confirmation, published: row.published,
    };
  }

  async confirm(point: MapCoordinates, userId: number, version?: string) {
    // Update the publication row before the pin. A simultaneous address edit
    // invalidates confirmation even when the previous address is later restored.
    const { rowCount } = await pool.query(`
      WITH changed AS (
        UPDATE church_location_publication
        SET version = version + 1, published = false,
            needs_confirmation = CASE WHEN $4::bigint IS NULL THEN needs_confirmation ELSE false END
        WHERE $4::bigint IS NULL OR version = $4
        RETURNING singleton
      ), saved AS (
        INSERT INTO church_settings (setting_key, setting_value, updated_by)
        SELECT $1, $2, $3 FROM changed
        ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value,
          updated_by = EXCLUDED.updated_by, updated_at = now()
        RETURNING id
      )
      SELECT pg_notify('community_map_changed', '') FROM saved`, [
      CHURCH_MAP_LOCATION_KEY, JSON.stringify(point), userId, version ?? null,
    ]);
    return rowCount === 1;
  }

  async setVisibility(version: string, published: boolean) {
    const { rowCount } = await pool.query(`
      UPDATE church_location_publication SET published = $2, version = version + 1
      WHERE version = $1::bigint AND (NOT $2 OR NOT needs_confirmation)`, [version, published]);
    return rowCount === 1;
  }
}
