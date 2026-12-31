import { AsyncLocalStorage } from 'node:async_hooks';
import { PoolClient } from 'pg';
import { pool } from '../config/database';

const context = new AsyncLocalStorage<PoolClient>();

/** Opt-in repository queries follow the current write, including its outbox inserts. */
export const db = () => context.getStore() ?? pool;

export function onClient<T>(client: PoolClient, work: () => Promise<T>): Promise<T> {
  return context.run(client, work);
}

export function joinTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const active = context.getStore();
  return active ? work(active) : inTransaction(work);
}

/** Runs `work` inside BEGIN/COMMIT, rolling back on any error. */
export async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await onClient(client, () => work(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
