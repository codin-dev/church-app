import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';

const MIGRATION_085 = readFileSync(join(MIGRATIONS, '085_hash_password_reset_tokens.sql'), 'utf8');
const pg = new ThrowawayPostgres();
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe.skipIf(!binDir)('migration 085_hash_password_reset_tokens', () => {
  beforeAll(() => pg.start('085'), 120000);
  afterAll(() => pg.stop());

  // A link sent before the update must keep working: the backend now looks up the SHA-256 of the token from the link
  it('replaces every stored token with the hash the backend computes', async () => {
    const { db } = await pg.freshDb();
    const { rows: [user] } = await db.query(`INSERT INTO users (email, password) VALUES ('ana@example.test', 'x') RETURNING id`);
    const sent = 'f'.repeat(64);
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, NOW() + INTERVAL '7 days')`, [user.id, sent]);
    await db.query(MIGRATION_085);
    const { rows } = await db.query('SELECT token FROM password_reset_tokens');
    expect(rows.map(r => r.token)).toEqual([sha256(sent)]);
  });
});
