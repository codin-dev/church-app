import { pool, waitForDatabase } from '../src/config/database';
import fs from 'fs';
import path from 'path';

export const runMigrations = async (): Promise<void> => {
  console.log('🔄 Starting database migrations...');

  const dbReady = await waitForDatabase();
  if (!dbReady) {
    throw new Error('Database connection failed after multiple retries');
  }

  // Try to find migrations directory - works in both dev and prod
  // Development: scripts/migrate.ts -> ../migrations (backend/scripts -> backend/migrations)
  // Production: dist/scripts/migrate.js -> ../../migrations (dist/scripts -> dist -> app root -> migrations)
  let migrationsDir = path.join(__dirname, '../../migrations');
  if (!fs.existsSync(migrationsDir)) {
    migrationsDir = path.join(__dirname, '../migrations');
  }
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();

  // Create pgmigrations tracking table if it doesn't exist (compatible with node-pg-migrate format)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pgmigrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      run_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  let newMigrationsCount = 0;

  for (const file of files) {
    // Skip seed.sql - it should be run manually with npm run seed
    if (file === 'seed.sql') {
      continue;
    }

    // Check if migration has already been executed (check fresh each time to handle seed migrations)
    const fileWithoutExt = file.replace('.sql', '');
    const result = await pool.query(
      'SELECT COUNT(*) as count FROM pgmigrations WHERE name = $1 OR name = $2',
      [fileWithoutExt, file]
    );

    if (parseInt(result.rows[0].count) > 0) {
      console.log(`⏭️  Skipping ${file} (already executed)`);
      continue;
    }

    console.log(`▶️  Running migration: ${file}`);
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

    try {
      // Execute migration
      await pool.query(sql);

      // Record successful migration (without .sql extension to match node-pg-migrate format)
      await pool.query(
        'INSERT INTO pgmigrations (name, run_on) VALUES ($1, CURRENT_TIMESTAMP)',
        [fileWithoutExt]
      );

      console.log(`✅ ${file} completed`);
      newMigrationsCount++;
    } catch (error) {
      console.error(`❌ ${file} failed:`, error);
      throw error;
    }
  }

  if (newMigrationsCount === 0) {
    console.log('✅ No new migrations to run. Database is up to date!');
  } else {
    console.log(`✅ Successfully executed ${newMigrationsCount} new migration(s)!`);
  }

  await ensureOneAccountPerMember();

  await pool.end();
};

/**
 * One account per person (see migration 060). The unique index cannot be built while older
 * data links a member to several users, so this runs on every deploy: it creates the index
 * as soon as an administrator has merged those accounts, and names them until then.
 */
const ensureOneAccountPerMember = async (): Promise<void> => {
  const index = await pool.query("SELECT 1 FROM pg_indexes WHERE indexname = 'users_member_id_unique'");
  if (index.rows[0]) return;

  // Ids only: deploy logs are no place for email addresses.
  const duplicates = await pool.query(
    `SELECT member_id, ARRAY_AGG(id ORDER BY id) AS user_ids
     FROM users WHERE member_id IS NOT NULL
     GROUP BY member_id HAVING COUNT(*) > 1`
  );
  if (duplicates.rows.length === 0) {
    await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS users_member_id_unique ON users (member_id) WHERE member_id IS NOT NULL');
    console.log('✅ One account per member is now enforced by the database.');
    return;
  }
  console.warn(
    '⚠️  Members with several accounts; merge them so one account per member can be enforced:',
    duplicates.rows.map(row => `member ${row.member_id}: users ${row.user_ids.join(', ')}`).join('; ')
  );
};

if (require.main === module) {
  runMigrations().catch(error => {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  });
}
