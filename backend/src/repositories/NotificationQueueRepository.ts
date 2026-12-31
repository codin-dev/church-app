import { db } from '../access/transaction';
import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import { sealSecret, openSecret, isSealed } from '../utils/secretBox';
import type { Delivery } from '../services/notifications/delivery';

export interface Lease {
  id: string;
  payloads: string[];
  attempts: number;
  token: string;
}

export const MAX_ATTEMPTS = 5;
const delays = [10, 60, 300, 1800];

export class NotificationQueueRepository {
  async enqueue(job: Delivery, options: { delay?: number; batch?: string; ttl?: number; urgent?: boolean; client?: PoolClient } = {}) {
    const payload = sealSecret(JSON.stringify(job));
    const result = await (options.client ?? db()).query(
      `INSERT INTO notification_queue(channel, payloads, priority, available_at, expires_at, batch_key, verification_id)
       VALUES ($1, ARRAY[$2::text], $3, now() + $4 * interval '1 second', now() + $5 * interval '1 second', $6, $7)
       ON CONFLICT (batch_key) DO UPDATE SET payloads = notification_queue.payloads || EXCLUDED.payloads
       WHERE notification_queue.expires_at > now() AND notification_queue.available_at > now()`,
      [job.channel, payload, options.urgent ? 1 : 0, options.delay ?? 0, options.ttl ?? 86400, options.batch ?? null,
        'challenge' in job ? job.challenge : null]
    );
    // An overdue batch can still be waiting for a worker after an outage.
    if (options.batch && result.rowCount === 0) await this.enqueue(job, { ...options, batch: undefined });
  }

  /** One immediate alert per kind. Later alerts share the original deadline, also across processes. */
  async window(event: string): Promise<number> {
    const { rows } = await db().query(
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
        SELECT id FROM notification_queue WHERE dispatch_started_at IS NULL AND failed_at IS NULL AND expires_at > now()
          AND available_at <= now() AND (lease_until IS NULL OR lease_until < now()) AND attempts < $1
        ORDER BY priority DESC, available_at, id FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE notification_queue q SET lease_token = gen_random_uuid(), lease_until = now() + interval '3 minutes', attempts = attempts + 1,
          batch_key = NULL FROM candidate WHERE q.id = candidate.id RETURNING q.id, q.payloads, q.attempts, q.lease_token AS token`,
      [MAX_ATTEMPTS]);
    return rows[0];
  }

  decode(row: Lease): Delivery[] {
    return row.payloads.map(value => {
      if (!isSealed(value)) throw new Error('Unsealed notification');
      return JSON.parse(openSecret(value)) as Delivery;
    });
  }

  /** Commit this fence before any external I/O. Expired leases cannot cross it. */
  async beginDispatch({ id, token }: Lease) {
    const result = await pool.query(
      `UPDATE notification_queue SET dispatch_started_at = now(), lease_until = now() + interval '3 minutes'
       WHERE id = $1 AND lease_token = $2 AND lease_until > now() AND expires_at > now()
         AND dispatch_started_at IS NULL AND failed_at IS NULL`, [id, token]);
    return result.rowCount === 1;
  }

  async complete({ id, token }: Lease) {
    await pool.query('DELETE FROM notification_queue WHERE id = $1 AND lease_token = $2', [id, token]);
  }

  async retry({ id, token, attempts }: Lease) {
    await pool.query(
      `UPDATE notification_queue SET lease_until = NULL, dispatch_started_at = NULL,
       available_at = now() + $3 * interval '1 second', failed_at = CASE WHEN attempts >= $4 THEN now() END
       WHERE id = $1 AND lease_token = $2`, [id, token, delays[attempts - 1] ?? 0, MAX_ATTEMPTS]);
  }

  async cleanup() {
    await pool.query(`UPDATE notification_queue SET failed_at = coalesce(failed_at, now()),
      lease_token = coalesce(lease_token, gen_random_uuid()), batch_key = NULL, payloads = '{}'::text[] WHERE expires_at <= now() AND cardinality(payloads) > 0
      AND (lease_until IS NULL OR lease_until < now())`);
    await pool.query(`UPDATE notification_queue SET failed_at = now()
      WHERE failed_at IS NULL AND dispatch_started_at IS NULL AND attempts >= $1 AND lease_until < now()`, [MAX_ATTEMPTS]);
    await pool.query("DELETE FROM notification_queue WHERE failed_at < now() - interval '7 days' AND cardinality(payloads) = 0");
  }

  async review() {
    const { rows } = await pool.query(`SELECT id, channel, payloads[1] AS payload, lease_token AS token,
      dispatch_started_at IS NOT NULL AS uncertain, coalesce(dispatch_started_at, failed_at) AS time,
      expires_at > now() AND cardinality(payloads) > 0 AS retryable
      FROM notification_queue WHERE failed_at IS NOT NULL OR (dispatch_started_at IS NOT NULL AND lease_until < now())
      ORDER BY (dispatch_started_at IS NOT NULL) DESC, id LIMIT 50`);
    return rows.map(({ payload, ...item }) => {
      let suffix = '';
      if (item.channel === 'sms' && payload) {
        try {
          const job = JSON.parse(openSecret(payload)) as Delivery;
          if ('to' in job) suffix = job.to.slice(-4);
        } catch { /* The operator can still inspect metadata if the key is unavailable. */ }
      }
      return { ...item, suffix };
    });
  }

  async resolve(token: string, retry: boolean) {
    const condition = `lease_token = $1 AND (failed_at IS NOT NULL OR
      (dispatch_started_at IS NOT NULL AND lease_until < now()))`;
    const result = await pool.query(retry
      ? `UPDATE notification_queue SET lease_token = NULL, dispatch_started_at = NULL, attempts = 0,
          failed_at = NULL, lease_until = NULL, available_at = now()
          WHERE ${condition} AND expires_at > now() AND cardinality(payloads) > 0`
      : `DELETE FROM notification_queue WHERE ${condition}`, [token]);
    return result.rowCount === 1;
  }

  async counts() {
    const { rows } = await pool.query(`SELECT
       count(*) FILTER (WHERE failed_at IS NULL AND attempts = 0)::int AS pending,
       count(*) FILTER (WHERE failed_at IS NULL AND attempts > 0 AND (dispatch_started_at IS NULL OR lease_until >= now()))::int AS processing,
       count(*) FILTER (WHERE failed_at IS NOT NULL OR (dispatch_started_at IS NOT NULL AND lease_until < now()))::int AS failed FROM notification_queue`);
    return rows[0];
  }
}

export const queue = new NotificationQueueRepository();
