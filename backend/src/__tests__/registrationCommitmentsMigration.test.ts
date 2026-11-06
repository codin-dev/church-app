import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../test/throwawayPostgres';

const MIGRATION_081 = readFileSync(join(MIGRATIONS, '081_registration_commitments_snapshot.sql'), 'utf8');
const pg = new ThrowawayPostgres();
const OLD = ['Unu', 'Doi', 'Trei'];

describe.skipIf(!binDir)('migration 081_registration_commitments_snapshot', () => {
  beforeAll(() => pg.start('081'), 120000);
  afterAll(() => pg.stop());

  async function request(db: import('pg').Client, accepted: boolean) {
    const { rows } = await db.query(
      `INSERT INTO registration_requests (first_name, last_name, birth_date, gender, commitments_accepted_at)
       VALUES ('A', 'B', '1990-01-01', 'M', $1) RETURNING id`, [accepted ? new Date() : null]);
    return rows[0].id as number;
  }

  it('gives old requests the list in the settings, so their forms print as before, and keeps it when the settings change', async () => {
    const { db } = await pg.freshDb();
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('membership_commitments', $1)`, [JSON.stringify(OLD)]);
    const accepted = await request(db, true);
    const notAccepted = await request(db, false);
    await db.query(MIGRATION_081);
    const read = async (id: number) => (await db.query('SELECT commitments_text FROM registration_requests WHERE id = $1', [id])).rows[0].commitments_text;
    expect(await read(accepted)).toEqual(OLD);
    expect(await read(notAccepted)).toBeNull();

    await db.query(`UPDATE church_settings SET setting_value = '[]' WHERE setting_key = 'membership_commitments'`);
    expect(await read(accepted)).toEqual(OLD);
  });

  it('leaves the snapshot empty when the database has no list', async () => {
    const { db } = await pg.freshDb();
    const id = await request(db, true);
    await db.query(MIGRATION_081);
    expect((await db.query('SELECT commitments_text FROM registration_requests WHERE id = $1', [id])).rows[0].commitments_text).toBeNull();
  });
});
