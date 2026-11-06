import { Pool, PoolConfig } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const poolConfig: PoolConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'church_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

export const pool = new Pool(poolConfig);

pool.on('error', (err: Error) => {
  console.error('Unexpected database error:', err);
  process.exit(-1);
});

export const testConnection = async (): Promise<boolean> => {
  try {
    const client = await pool.connect();
    await client.query('SELECT NOW()');
    client.release();
    return true;
  } catch (error) {
    console.error('Database connection failed:', error);
    return false;
  }
};

/**
 * Waits for the database to become reachable, retrying with a fixed
 * delay between attempts.
 *
 * This protects against transient startup races (e.g. the database
 * container/service still booting, restarting, or briefly unreachable
 * on the network) which would otherwise cause the backend process to
 * exit immediately and stay down until manually redeployed.
 */
export const waitForDatabase = async (
  maxRetries = parseInt(process.env.DB_CONNECT_MAX_RETRIES || '10'),
  delayMs = parseInt(process.env.DB_CONNECT_RETRY_DELAY_MS || '5000')
): Promise<boolean> => {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const connected = await testConnection();
    if (connected) {
      return true;
    }

    if (attempt < maxRetries) {
      console.warn(
        `Database not reachable yet (attempt ${attempt}/${maxRetries}). Retrying in ${delayMs}ms...`
      );
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return false;
};
