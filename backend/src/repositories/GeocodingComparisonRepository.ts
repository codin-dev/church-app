import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type { ExternalSource, SourceResult } from '../services/ExternalGeocoders';
import type { Address } from '../types/geocoding';
import { ConflictError } from '../utils/errors';

const eligibility = `NOT m.deleted AND m.member_status = 'active'
  AND nullif(trim(m.address_city), '') IS NOT NULL`;
const address = `trim(m.address_city) AS city, trim(coalesce(m.address_street, '')) AS street,
  trim(coalesce(m.address_street_no, '')) AS number`;
const selected = `($1::int[] IS NULL OR m.id = ANY($1))`;

interface Counts extends QueryResultRow {
  members: number;
  addresses: number;
}

interface Work extends Address {
  ids: string[];
  sources: ExternalSource[];
}

export class GeocodingComparisonRepository {
  constructor(private readonly pool: Pool) {}

  async preview(ids: number[] | null, connection = this.pool as Pick<PoolClient, 'query'>): Promise<Counts> {
    const { rows } = await connection.query<Counts>(`
      SELECT count(*)::int AS members,
             count(DISTINCT (lower(city), lower(street), lower(number)))::int AS addresses
      FROM (SELECT ${address} FROM members m WHERE ${eligibility} AND ${selected}) eligible`, [ids]);
    return rows[0];
  }

  async enqueue(userId: number, ids: number[] | null, sources: ExternalSource[], expected: Counts) {
    const connection = await this.pool.connect();
    try {
      await connection.query('BEGIN');
      await connection.query('SELECT pg_advisory_xact_lock(7301, $1)', [userId]);
      const pending = await connection.query(`
        SELECT 1 FROM geocoding_batches b JOIN geocoding_jobs j ON j.batch_id = b.id
        WHERE b.requested_by = $1 AND b.expires_at > now() AND j.state = 'pending' LIMIT 1`, [userId]);
      if (pending.rowCount) throw new ConflictError('Ai deja o comparație în lucru.');
      const locked = await connection.query<{ id: number }>(`
        SELECT m.id FROM members m WHERE ${eligibility} AND ${selected} ORDER BY m.id FOR SHARE`, [ids]);
      const members = locked.rows.map(row => row.id);
      const counts = await this.preview(members, connection);
      if (counts.members === 0 || counts.members !== expected.members || counts.addresses !== expected.addresses) {
        throw new ConflictError('Selecția s-a schimbat. Verifică din nou estimarea.');
      }
      const { rows: [{ id }] } = await connection.query<{ id: string }>(
        'INSERT INTO geocoding_batches (requested_by, sources) VALUES ($1, $2) RETURNING id', [userId, sources],
      );
      await connection.query(`
        INSERT INTO geocoding_jobs (member_id, batch_id)
        SELECT m.id, $2 FROM members m WHERE ${eligibility} AND ${selected}`, [members, id]);
      await connection.query('COMMIT');
      return id;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally { connection.release(); }
  }

  async next(client: PoolClient): Promise<Work | undefined> {
    const { rows } = await client.query<Work>(`
      WITH ready AS (
        SELECT j.id, j.batch_id, b.sources, ${address}
        FROM geocoding_jobs j JOIN geocoding_batches b ON b.id = j.batch_id
        JOIN members m ON m.id = j.member_id
        WHERE b.expires_at > now() AND j.state = 'pending' AND ${eligibility}
      ), first_job AS (SELECT * FROM ready ORDER BY id LIMIT 1)
      SELECT f.city, f.street, f.number, f.sources, array_agg(r.id) AS ids
      FROM first_job f JOIN ready r ON r.batch_id = f.batch_id
        AND lower(r.city) = lower(f.city) AND lower(r.street) = lower(f.street) AND lower(r.number) = lower(f.number)
      GROUP BY f.city, f.street, f.number, f.sources`);
    return rows[0];
  }

  async finish(client: PoolClient, ids: string[], results: SourceResult[]) {
    await client.query(`
      UPDATE geocoding_jobs SET state = 'compared', comparison = $2::jsonb
      WHERE id = ANY($1::bigint[]) AND state = 'pending'`, [ids, JSON.stringify(results)]);
  }

  async latest(userId: number) {
    const { rows } = await this.pool.query<{ id: string }>(`
      SELECT id FROM geocoding_batches WHERE requested_by = $1 AND expires_at > now() ORDER BY id DESC LIMIT 1`, [userId]);
    return rows[0]?.id ?? null;
  }

  async results(userId: number, batchId: string, page: number, limit: number) {
    const { rows } = await this.pool.query(`
      WITH batch AS (SELECT id FROM geocoding_batches WHERE requested_by = $1 AND id = $2 AND expires_at > now()),
      counts AS (
        SELECT count(*)::int AS total, count(*) FILTER (WHERE state = 'pending')::int AS pending
        FROM geocoding_jobs WHERE batch_id = (SELECT id FROM batch)
      ), items AS (
        SELECT j.id::text, CASE WHEN ${eligibility} THEN m.id END AS "memberId",
          CASE WHEN ${eligibility} THEN m.full_name END AS name,
          j.state, j.comparison AS results,
          CASE WHEN ${eligibility} THEN l.precision_level = 'confirmed' END AS "manualPin",
          CASE WHEN ${eligibility} THEN l.latitude END AS "currentLatitude",
          CASE WHEN ${eligibility} THEN l.longitude END AS "currentLongitude",
          CASE WHEN ${eligibility} THEN m.xmin::text || ':' || coalesce(l.xmin::text, '-') END AS version,
          CASE WHEN ${eligibility} THEN
            concat_ws(', ', concat_ws(' ', m.address_street, m.address_street_no), m.address_city) END AS address
        FROM geocoding_jobs j JOIN members m ON m.id = j.member_id
        LEFT JOIN member_locations l ON l.member_id = m.id
        WHERE j.batch_id = (SELECT id FROM batch)
        ORDER BY j.id LIMIT $3 OFFSET $4
      )
      SELECT counts.*, coalesce((SELECT json_agg(items) FROM items), '[]') AS items
      FROM batch CROSS JOIN counts`, [userId, batchId, limit, (page - 1) * limit]);
    return rows[0];
  }

  async currentResult(client: PoolClient, userId: number, jobId: string) {
    const { rows } = await client.query<{ comparison: SourceResult[]; member_id: number }>(`
      SELECT j.comparison, j.member_id FROM geocoding_jobs j JOIN geocoding_batches b ON b.id = j.batch_id
      WHERE j.id = $1 AND b.requested_by = $2 AND b.expires_at > now() AND j.state = 'compared'`, [jobId, userId]);
    return rows[0];
  }

  async markApplied(client: PoolClient, jobId: string) {
    await client.query("UPDATE geocoding_jobs SET state = 'applied' WHERE id = $1", [jobId]);
  }

  async purge(client: PoolClient) {
    await client.query('DELETE FROM geocoding_batches WHERE expires_at <= now()');
  }
}
