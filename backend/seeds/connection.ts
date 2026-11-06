import fs from 'fs';
import dotenv from 'dotenv';
import { Pool } from 'pg';

/**
 * Prepares the environment variables for the connection to the local database.
 * On the host, `DB_HOST=postgres` (the name inside the Docker network) does not resolve,
 * so the container's published port is used. Must be called
 * before any import from `src/config/database`.
 */
export function prepareConnectionEnv(env: NodeJS.ProcessEnv = process.env): void {
  dotenv.config();
  const insideDocker = fs.existsSync('/.dockerenv');
  if (env.DB_HOST === 'postgres' && !insideDocker) {
    env.DB_HOST = 'localhost';
    env.DB_PORT = env.POSTGRES_HOST_PORT ?? '5432';
  }
}

export function createPool(env: NodeJS.ProcessEnv = process.env): Pool {
  return new Pool({
    host: env.DB_HOST || 'localhost',
    port: parseInt(env.DB_PORT || '5432', 10),
    database: env.DB_NAME || 'church_db',
    user: env.DB_USER || 'postgres',
    password: env.DB_PASSWORD,
    max: 1,
    connectionTimeoutMillis: 5000,
  });
}
