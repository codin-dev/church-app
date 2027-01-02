import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client, Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { binDir, MIGRATIONS, mustRun, ThrowawayPostgres } from '../../test/throwawayPostgres';
import { GeocodingRepository } from '../../repositories/GeocodingRepository';
import { GeocodingService } from '../GeocodingService';
import type { Geocoder } from '../GeocodingProvider';

const pg = new ThrowawayPostgres();
const migration = ['094_address_geocoding.sql', '099_hybrid_geocoding.sql']
  .map(file => readFileSync(join(MIGRATIONS, file), 'utf8')).join('\n');
const located = { status: 'located', latitude: 45.1, longitude: 25.2, precision: 'house' } as const;
let db: Client;
let pool: Pool;

async function person(city: string | null = 'Example', status = 'active'): Promise<number> {
  const result = await db.query(`
    INSERT INTO members (first_name, last_name, full_name, birth_date, gender, member_status,
                         address_city, address_street, address_street_no, address_appartment_no)
    VALUES ('Test', 'Person', 'Test Person', '1980-01-01', 'M', $2, $1, 'Example Road', '7', 88)
    RETURNING id`, [city, status]);
  return result.rows[0].id;
}

const service = (provider: Geocoder) => new GeocodingService(new GeocodingRepository(pool), provider);
const jobs = async () => (await db.query('SELECT member_id, state, attempts FROM geocoding_jobs ORDER BY id')).rows;
const locations = async () => (await db.query('SELECT member_id, latitude, longitude, precision_level FROM member_locations ORDER BY member_id')).rows;

describe.skipIf(!binDir && !mustRun)('persistent address geocoding', () => {
  beforeAll(async () => { await pg.start('094'); }, 60000);
  beforeEach(async () => { ({ db, pool } = await pg.freshDb()); });
  afterAll(async () => { await pg.stop(); });

  it('backfills eligible addresses, batches shared buildings once and ignores unrelated edits', async () => {
    const id = await person();
    await person(null);
    await person('   ');
    await person('Example', 'transfer');
    const confirmed = await person();
    await db.query("INSERT INTO member_locations VALUES ($1, 44, 24, 'confirmed')", [confirmed]);
    await db.query(migration);
    expect(await jobs()).toEqual([{ member_id: id, attempts: 0, state: 'pending' }]);
    await person(' EXAMPLE ');
    await person('Other');
    const provider = vi.fn<Geocoder>().mockResolvedValue(located);
    await service(provider).batch(1);
    expect(provider.mock.calls).toEqual([[{ city: 'Example', street: 'Example Road', number: '7' }]]);
    expect(await locations()).toHaveLength(3);
    await db.query("UPDATE members SET notes = 'Changed'");
    expect(await jobs()).toHaveLength(1);
    await service(provider).batch(10);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(await jobs()).toEqual([]);
  });

  it('reuses automatic results for later arrivals but keeps manual coordinates private to one record', async () => {
    await db.query(migration);
    const first = await person();
    await db.query("INSERT INTO member_locations VALUES ($1, 44, 24, 'confirmed')", [first]);
    expect(await jobs()).toEqual([]);
    const second = await person();
    const provider = vi.fn<Geocoder>().mockResolvedValue(located);
    await service(provider).batch(1);
    const third = await person();
    await service(provider).batch(1);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(await locations()).toMatchObject([
      { member_id: first, latitude: 44 },
      { member_id: second, latitude: located.latitude },
      { member_id: third, latitude: located.latitude },
    ]);
  });

  it('discards obsolete results after a move back, deactivation, soft deletion or confirmation', async () => {
    await db.query(migration);
    const moved = await person();
    const inactive = await person();
    const deleted = await person();
    const manual = await person();
    await service(async () => {
      await db.query("UPDATE members SET address_city = 'Other' WHERE id = $1", [moved]);
      await db.query("UPDATE members SET address_city = 'Example' WHERE id = $1", [moved]);
      await db.query("UPDATE members SET member_status = 'transfer' WHERE id = $1", [inactive]);
      await db.query('UPDATE members SET deleted = true WHERE id = $1', [deleted]);
      await db.query("INSERT INTO member_locations VALUES ($1, 44, 24, 'confirmed')", [manual]);
      return located;
    }).batch(1);
    expect(await locations()).toEqual([{ member_id: manual, latitude: 44, longitude: 24, precision_level: 'confirmed' }]);
    expect(await jobs()).toEqual([{ member_id: moved, state: 'pending', attempts: 0 }]);
    await db.query("UPDATE members SET member_status = 'active' WHERE id = $1", [inactive]);
    await db.query('UPDATE members SET address_city = NULL WHERE id = $1', [moved]);
    expect(await jobs()).toEqual([{ member_id: inactive, state: 'pending', attempts: 0 }]);
  });

  it('does not send duplicate requests from a concurrent replica and recovers after failure', async () => {
    await db.query(migration);
    await person();
    const second = vi.fn<Geocoder>().mockResolvedValue(located);
    await expect(service(async () => {
      await service(second).batch(1);
      throw new Error('interrupted');
    }).batch(1)).rejects.toThrow('interrupted');
    expect(second).not.toHaveBeenCalled();
    // Destroying the failed client returns before PostgreSQL finishes closing its session.
    // Wait for that session's lock to disappear before starting the recovery batch.
    await vi.waitFor(async () => {
      const locks = await db.query(`
        SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`);
      expect(locks.rows).toHaveLength(0);
    }, { timeout: 3000 });
    await service(second).batch(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(await locations()).toHaveLength(1);
  });

  it('retries a transient failure once for the group and keeps only the successful result', async () => {
    await db.query(migration);
    await person();
    await person();
    const provider = vi.fn<Geocoder>().mockResolvedValueOnce({ status: 'retry' }).mockResolvedValue(located);
    const worker = service(provider);
    await worker.batch(3);
    expect(await locations()).toEqual([]);
    await db.query('UPDATE geocoding_jobs SET available_at = now()');
    await worker.batch(3);
    expect(await locations()).toHaveLength(2);
    expect(await jobs()).toEqual([]);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('backs off, caps retries and queues a fresh job after address edits', async () => {
    await db.query(migration);
    const id = await person();
    const provider = vi.fn<Geocoder>().mockResolvedValue({ status: 'retry' });
    const worker = service(provider);
    for (let n = 1; n <= 5; n++) {
      await worker.batch(1);
      await worker.batch(1);
      expect(provider).toHaveBeenCalledTimes(n);
      await db.query('UPDATE geocoding_jobs SET available_at = now()');
    }
    expect(await jobs()).toEqual([{ member_id: id, state: 'failed', attempts: 5 }]);
    await db.query("UPDATE members SET address_street_no = '9' WHERE id = $1", [id]);
    await service(async () => located).batch(1);
    expect(await jobs()).toEqual([]);
    expect(await locations()).toHaveLength(1);
  });

  it('leaves uncertain and missing matches for review without creating pins', async () => {
    await db.query(migration);
    await person();
    await person('Other');
    await service(async ({ city }) => ({ status: city === 'Other' ? 'unmatched' : 'ambiguous' })).batch(5);
    expect((await jobs()).map(job => job.state)).toEqual(['ambiguous', 'unmatched']);
    expect(await locations()).toEqual([]);
  });
});
