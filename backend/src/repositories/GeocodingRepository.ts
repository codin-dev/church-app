import type { Pool, PoolClient } from 'pg';
import type { Address, Match } from '../types/geocoding';

interface Work extends Address {
  ids: string[];
  cached: Extract<Match, { status: 'located' }> | null;
}

// A session lock serializes address batches across replicas without holding a transaction
// during index lookups. A disconnected worker leaves its pending jobs available for recovery.
const LOCK = 7301004203;

export class GeocodingRepository {
  constructor(private readonly pool: Pool) {}

  async withWorker(run: (client: PoolClient) => Promise<void>): Promise<void> {
    const client = await this.pool.connect();
    let destroy = false;
    // A disconnect during a lookup would otherwise emit an unhandled error.
    const disconnected = () => { destroy = true; };
    client.on('error', disconnected);
    try {
      const result = await client.query('SELECT pg_try_advisory_lock($1) AS acquired', [LOCK]);
      if (!result.rows[0].acquired) return;
      await run(client);
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK]);
    } catch (error) {
      destroy = true;
      throw error;
    } finally {
      client.off('error', disconnected);
      client.release(destroy);
    }
  }

  async next(client: PoolClient): Promise<Work | undefined> {
    // Read only the three address fields. Group units at one street number together.
    const { rows } = await client.query<Work>(`
      WITH ready AS (
        SELECT j.id, j.available_at, trim(m.address_city) AS city,
               trim(coalesce(m.address_street, '')) AS street,
               trim(coalesce(m.address_street_no, '')) AS number
        FROM geocoding_jobs j JOIN members m ON m.id = j.member_id
        WHERE j.batch_id IS NULL AND j.state = 'pending' AND j.available_at <= now()
          AND NOT m.deleted AND m.member_status = 'active'
          AND NOT EXISTS (SELECT FROM member_locations WHERE member_id = m.id)
      ), first_job AS (SELECT * FROM ready ORDER BY available_at, id LIMIT 1)
      SELECT f.city, f.street, f.number, array_agg(r.id) AS ids,
        (SELECT json_build_object('status', 'located', 'precision', l.precision_level,
                                  'latitude', l.latitude, 'longitude', l.longitude)
         FROM member_locations l JOIN members m ON m.id = l.member_id
         WHERE NOT m.deleted AND m.member_status = 'active' AND l.precision_level <> 'confirmed'
           AND l.geocoding_source = 'local'
           AND lower(trim(m.address_city)) = lower(f.city)
           AND lower(trim(coalesce(m.address_street, ''))) = lower(f.street)
           AND lower(trim(coalesce(m.address_street_no, ''))) = lower(f.number)
         ORDER BY m.id LIMIT 1) AS cached
      FROM first_job f JOIN ready r ON lower(r.city) = lower(f.city)
        AND lower(r.street) = lower(f.street) AND lower(r.number) = lower(f.number)
      GROUP BY f.city, f.street, f.number`);
    return rows[0];
  }

  async finish(client: PoolClient, ids: string[], result: Match): Promise<void> {
    if (result.status !== 'located') {
      await client.query(`
        UPDATE geocoding_jobs
        SET attempts = attempts + 1,
            state = CASE WHEN $2::text <> 'retry' THEN $2
                         WHEN attempts >= 4 THEN 'failed' ELSE 'pending' END,
            available_at = now() + interval '1 minute' * power(2, attempts)
        WHERE id = ANY($1::bigint[])`, [ids, result.status]);
      return;
    }

    await client.query('BEGIN');
    try {
      // Lock members first, like an address edit. Re-read job IDs in a new snapshot
      // after any concurrent edit commits. Never overwrite a manually confirmed pin.
      await client.query(`
        SELECT m.id FROM members m JOIN geocoding_jobs j ON j.member_id = m.id
        WHERE j.id = ANY($1::bigint[]) ORDER BY m.id FOR UPDATE OF m`, [ids]);
      await client.query(`
        WITH finished AS (
          DELETE FROM geocoding_jobs WHERE id = ANY($1::bigint[]) RETURNING member_id
        )
        INSERT INTO member_locations (member_id, latitude, longitude, precision_level, geocoding_source)
        SELECT member_id, $2, $3, $4, $5 FROM finished
        ON CONFLICT (member_id) DO NOTHING`, [ids, result.latitude, result.longitude, result.precision, result.source ?? 'local']);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
}
