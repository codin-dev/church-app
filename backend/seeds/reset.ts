import type { PoolClient } from 'pg';
import { prepareConnectionEnv, createPool } from './connection';
import { assertResetAllowed, inspectDatabase } from './guard';

async function summarize(client: PoolClient): Promise<void> {
  const tables = await client.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
  );
  console.log('\nRezumat (rânduri pe tabel):');
  let total = 0;
  for (const { tablename } of tables.rows) {
    const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM "${tablename}"`);
    if (rows[0].n > 0) console.log(`   ${tablename}: ${rows[0].n}`);
    total += rows[0].n;
  }
  console.log(`   (${tables.rows.length} tabele, ${total} rânduri în total)`);
}

async function wipeSchema(): Promise<void> {
  const pool = createPool();
  const client = await pool.connect();
  try {
    assertResetAllowed(process.env, await inspectDatabase(client));
    console.log('🗑️  Golesc schema public...');
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  } finally {
    client.release();
    await pool.end();
  }
}

async function seedDatabase(): Promise<void> {
  const { createContext } = await import('./context');
  const { modules } = await import('./index');
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ctx = createContext(client);
    for (const mod of modules) {
      console.log(`🌱 ${mod.name}`);
      await mod.run(ctx);
    }
    await client.query(
      'CREATE TABLE local_dev_marker (seeded_at TIMESTAMPTZ NOT NULL DEFAULT NOW())'
    );
    await client.query('INSERT INTO local_dev_marker DEFAULT VALUES');
    // The local database has accounts: it must not ask for the setup wizard
    await client.query('UPDATE setup_state SET completed_at = NOW() WHERE id = 1');
    await client.query('COMMIT');
    await summarize(client);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main(): Promise<void> {
  prepareConnectionEnv();
  await wipeSchema();

  // Late import: `src/config/database` reads the environment on load.
  const { runMigrations } = await import('../scripts/migrate');
  await runMigrations();

  await seedDatabase();
  console.log('\n✅ Baza locală a fost resetată și populată cu date fictive.');
}

main().catch(error => {
  console.error(`❌ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
