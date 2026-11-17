import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';

const pg = new ThrowawayPostgres();

const insertClient = (clientId: string) =>
  `INSERT INTO oidc_clients (client_id, client_secret_enc, redirect_uris, hub_url, hub_name)
   VALUES ('${clientId}', 'enc', ARRAY['https://hub.example.com/cb'], 'https://hub.example.com', 'Hub')`;

describe.skipIf(!binDir)('migration 088_oidc_provider', () => {
  beforeAll(() => pg.start('088'), 120000);
  afterAll(() => pg.stop());

  it('creates both tables', async () => {
    const { db } = await pg.freshDb();
    await db.query(readFileSync(join(MIGRATIONS, '088_oidc_provider.sql'), 'utf8'));
    const { rows } = await db.query(
      `SELECT table_name FROM information_schema.tables WHERE table_name IN ('oidc_payloads','oidc_clients') ORDER BY 1`);
    expect(rows.map(r => r.table_name)).toEqual(['oidc_clients', 'oidc_payloads']);
  });

  it('allows only one active client', async () => {
    const { db } = await pg.freshDb();
    await db.query(readFileSync(join(MIGRATIONS, '088_oidc_provider.sql'), 'utf8'));
    await db.query(insertClient('a'));
    await expect(db.query(insertClient('b'))).rejects.toMatchObject({ code: '23505' });
    await db.query(`UPDATE oidc_clients SET disabled_at = now() WHERE client_id = 'a'`);
    await db.query(insertClient('b'));
  });
});
