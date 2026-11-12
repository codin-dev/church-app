import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: { query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args) },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { mayConfirmTo } from '../confirmationEmailGate';

const pg = new ThrowawayPostgres();
let db: Client;

const baptism = async (email: string, hoursAgo = 0) => (await db.query(
  `INSERT INTO baptism_requests (first_name, last_name, birth_date, birth_place, birth_county, residence_city,
     residence_address, phone, email, created_at)
   VALUES ('Ion', 'Test', '1990-01-01', 'Oras', 'Judet', 'Oras', 'Strada 1', '0712345678', $1,
     CURRENT_TIMESTAMP - ($2 * INTERVAL '1 hour')) RETURNING id`, [email, hoursAgo])).rows[0].id as number;
const registration = async (email: string) => (await db.query(
  `INSERT INTO registration_requests (first_name, last_name, birth_date, gender, email)
   VALUES ('Ion', 'Test', '1990-01-01', 'M', $1) RETURNING id`, [email])).rows[0].id as number;

describe.skipIf(!binDir)('confirmation emails from the public forms', () => {
  beforeAll(async () => {
    await pg.start('999');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  }, 180000);
  afterAll(async () => { await pg.stop(); });

  // The forms are public: one address gets at most one confirmation a day, so the church's mail server
  // cannot be used to send message after message to somebody
  it('confirms the first request to an address, not a second one the same day', async () => {
    const first = await baptism('someone@example.test');
    expect(await mayConfirmTo('baptism', 'someone@example.test', first)).toBe(true);
    const second = await baptism('Someone@Example.test ');
    expect(await mayConfirmTo('baptism', 'Someone@Example.test ', second)).toBe(false);
  });

  it('confirms again after a day, and each form counts on its own', async () => {
    await baptism('later@example.test', 30);
    const today = await baptism('later@example.test');
    expect(await mayConfirmTo('baptism', 'later@example.test', today)).toBe(true);
    const form = await registration('later@example.test');
    expect(await mayConfirmTo('registration', 'later@example.test', form)).toBe(true);
    const again = await registration('later@example.test');
    expect(await mayConfirmTo('registration', 'later@example.test', again)).toBe(false);
  });
});
