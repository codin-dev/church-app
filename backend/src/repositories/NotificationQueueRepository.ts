import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import { sealSecret, openSecret, isSealed } from '../utils/secretBox';
import type { Delivery } from '../services/notifications/delivery';

export interface Lease {
  id: string;
  payloads: string[];
  attempts: number;
}

export const MAX_ATTEMPTS = 5;
const delays = [10, 60, 300, 1800];

export class NotificationQueueRepository {
  async enqueue(job: Delivery, options: { delay?: number; batch?: string; ttl?: number; urgent?: boolean; client?: PoolClient } = {}) {
    const payload = sealSecret(JSON.stringify(job));
    await (options.client ?? pool).query(
      `INSERT INTO notification_queue(channel, payloads, priority, available_at, expires_at, batch_key)
       VALUES ($1, ARRAY[$2::text], $3, now() + $4 * interval '1 second', now() + $5 * interval '1 second', $6)
       ON CONFLICT (batch_key) DO UPDATE SET payloads = notification_queue.payloads || EXCLUDED.payloads`,
      [job.channel, payload, options.urgent ? 1 : 0, options.delay ?? 0, options.ttl ?? 86400, options.batch ?? null]
    );
  }

  /** One immediate alert per kind. Later alerts share the original deadline, also across processes. */
  async window(event: string): Promise<number> {
    const { rows } = await pool.query(
      `INSERT INTO notification_windows(event, closes_at) VALUES ($1, now() + interval '1 minute')
       ON CONFLICT (event) DO UPDATE SET closes_at = CASE WHEN notification_windows.closes_at <= now()
         THEN EXCLUDED.closes_at ELSE notification_windows.closes_at END
       RETURNING CASE WHEN closes_at = now() + interval '1 minute' THEN 0
         ELSE ceil(extract(epoch FROM closes_at - now())) END AS delay`, [event]);
    return Number(rows[0].delay);
  }

  async take(): Promise<Lease | undefined> {
    const { rows } = await pool.query<Lease>(
      `WITH candidate AS (
        SELECT id FROM notification_queue WHERE failed_at IS NULL AND expires_at > now()
          AND available_at <= now() AND (lease_until IS NULL OR lease_until < now()) AND attempts < $1
        ORDER BY priority DESC, available_at, id FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE notification_queue q SET lease_until = now() + interval '3 minutes', attempts = attempts + 1,
          batch_key = NULL FROM candidate WHERE q.id = candidate.id RETURNING q.id, q.payloads, q.attempts`,
      [MAX_ATTEMPTS]);
    return rows[0];
  }

  decode(row: Lease): Delivery[] {
    return row.payloads.map(value => {
      if (!isSealed(value)) throw new Error('Unsealed notification');
      return JSON.parse(openSecret(value)) as Delivery;
    });
  }

  async complete({ id, attempts }: Lease) {
    await pool.query('DELETE FROM notification_queue WHERE id = $1 AND attempts = $2', [id, attempts]);
  }

  async retry({ id, attempts }: Lease) {
    await pool.query(
      `UPDATE notification_queue SET lease_until = NULL, available_at = now() + $3 * interval '1 second',
       failed_at = CASE WHEN attempts >= $4 THEN now() END,
       payloads = CASE WHEN attempts >= $4 THEN '{}'::text[] ELSE payloads END
       WHERE id = $1 AND attempts = $2`, [id, attempts, delays[attempts - 1] ?? 0, MAX_ATTEMPTS]);
  }

  async cleanup() {
    await pool.query(`DELETE FROM notification_queue WHERE (expires_at <= now() AND failed_at IS NULL)
      OR failed_at < now() - interval '7 days'`);
    await pool.query(`UPDATE notification_queue SET failed_at = now(), payloads = '{}'::text[]
      WHERE failed_at IS NULL AND attempts >= $1 AND lease_until < now()`, [MAX_ATTEMPTS]);
  }

  async counts() {
    const { rows } = await pool.query(`SELECT
       count(*) FILTER (WHERE failed_at IS NULL AND attempts = 0)::int AS pending,
       count(*) FILTER (WHERE failed_at IS NULL AND attempts > 0)::int AS processing,
       count(*) FILTER (WHERE failed_at IS NOT NULL)::int AS failed FROM notification_queue`);
    return rows[0];
  }
}

export const queue = new NotificationQueueRepository();
