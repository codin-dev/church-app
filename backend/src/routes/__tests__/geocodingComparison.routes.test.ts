import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'node:net';
import type { Client, Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '../../config/env';
import { errorHandler } from '../../middleware/errorHandler';
import { GeocodingComparisonRepository } from '../../repositories/GeocodingComparisonRepository';
import { GeocodingRepository } from '../../repositories/GeocodingRepository';
import { GeocodingService } from '../../services/GeocodingService';
import { binDir, mustRun, ThrowawayPostgres } from '../../test/throwawayPostgres';
import routes from '../communityMap.routes';

const holder = vi.hoisted(() => ({ pool: null as Pool | null }));
vi.mock('../../config/database', () => ({
  pool: { connect: () => holder.pool!.connect(), query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args) },
}));

const pg = new ThrowawayPostgres();
const app = express().use(express.json()).use('/map', routes).use(errorHandler);
const local = { status: 'located', precision: 'house', latitude: 45.1, longitude: 25.2 } as const;
const different = { ...local, latitude: 46.5 };
let server: ReturnType<typeof app.listen>;
let base: string;
let db: Client;
let token: string;

async function admin(email: string) {
  const { rows: [{ id }] } = await db.query("INSERT INTO users (email, password) VALUES ($1, 'unused') RETURNING id", [email]);
  await db.query("INSERT INTO user_roles SELECT $1, id FROM roles WHERE name = 'admin'", [id]);
  return jwt.sign({ userId: id, email }, config.jwt.secret);
}

async function member(city: string | null, kind: 'house' | 'confirmed' | null = null, status = 'active') {
  const { rows: [{ id }] } = await db.query(`
    INSERT INTO members (first_name, last_name, full_name, birth_date, gender, member_status, address_city,
      address_street, address_street_no, address_appartment_no)
    VALUES ('Test', 'Person', 'Test Person', '1980-01-01', 'F', $2, $1, 'Strada Exemplului', '7', 88) RETURNING id`, [city, status]);
  if (kind) await db.query('INSERT INTO member_locations (member_id, latitude, longitude, precision_level) VALUES ($1, 44, 24, $2)', [id, kind]);
  return id as number;
}

const request = (path: string, method: 'GET' | 'POST' | 'PUT', body?: object, bearer = token) => fetch(base + path, {
  method,
  headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
  body: body && JSON.stringify(body),
});

async function start(ids: number[] | null) {
  const preview = await request('/preview', 'POST', { ids });
  expect(preview.status).toBe(200);
  expect(preview.headers.get('cache-control')).toContain('no-store');
  const { data } = await preview.json();
  const response = await request('', 'POST', { ids, ...data });
  expect(response.status).toBe(202);
  return { preview: data, batchId: (await response.json()).data.id as string };
}

async function results(batchId: string) {
  const response = await request(`/${batchId}/results`, 'POST', { page: 1 });
  expect(response.status).toBe(200);
  return (await response.json()).data;
}

function worker(providers: ConstructorParameters<typeof GeocodingService>[2] = [], lookup = async () => local) {
  return new GeocodingService(
    new GeocodingRepository(holder.pool!), lookup, providers, new GeocodingComparisonRepository(holder.pool!),
  );
}

describe.skipIf(!binDir && !mustRun)('queued address source comparisons', () => {
  beforeAll(async () => {
    await pg.start('100');
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/map/address-quality/comparisons`;
  }, 60000);

  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    token = await admin('reviewer@example.com');
    vi.stubEnv('GEOCODING_PROVIDER_ORDER', '');
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    server?.close();
    await pg.stop();
  });

  it('processes a selected offline batch and keeps its result private to the requester', async () => {
    const selected = await member('Localitate Exemplu', 'house');
    await member('Alta', 'house');
    const { preview, batchId } = await start([selected]);
    expect(preview).toEqual({ members: 1, addresses: 1, externalRequests: 0, sources: [] });
    expect(await results(batchId)).toMatchObject({ pending: 1, total: 1 });
    await worker().batch(1);
    expect(await results(batchId)).toMatchObject({ pending: 0, total: 1,
      items: [{ memberId: selected, results: [{ source: 'local', result: local }] }] });
    const outsider = await admin('other@example.com');
    expect((await request(`/${batchId}/results`, 'POST', { page: 1 }, outsider)).status).toBe(404);
    expect((await fetch(base + '/latest')).status).toBe(401);
  });

  it('groups an all-member batch, reports contradictory and unavailable sources, and protects manual pins', async () => {
    vi.stubEnv('GEOCODING_PROVIDER_ORDER', 'tomtom,geoapify');
    vi.stubEnv('TOMTOM_GEOCODING_KEY', 'example');
    vi.stubEnv('TOMTOM_GEOCODING_STORAGE_APPROVED', 'true');
    vi.stubEnv('TOMTOM_GEOCODING_COMPARISON_APPROVED', 'true');
    vi.stubEnv('GEOAPIFY_GEOCODING_KEY', 'example');
    const existing = await member('Localitate Exemplu', 'house');
    const confirmed = await member('LOCALITATE EXEMPLU', 'confirmed');
    await member(null);
    await member('Altă localitate', null, 'transfer');
    const tomtom = vi.fn().mockResolvedValue(different);
    const geoapify = vi.fn().mockResolvedValue({ status: 'unavailable' });
    const { preview, batchId } = await start(null);
    expect(preview).toMatchObject({ members: 2, addresses: 1, externalRequests: 2 });
    const duplicate = await request('', 'POST', { ids: null, ...preview });
    expect(duplicate.status).toBe(409);
    await worker([['tomtom', tomtom], ['geoapify', geoapify]]).batch(1);
    expect(tomtom).toHaveBeenCalledExactlyOnceWith({ city: 'Localitate Exemplu', street: 'Strada Exemplului', number: '7' });
    expect(geoapify).toHaveBeenCalledTimes(1);
    const data = await results(batchId);
    expect(data).toMatchObject({ pending: 0, total: 2 });
    const manual = data.items.find((item: { memberId: number }) => item.memberId === confirmed);
    const current = data.items.find((item: { memberId: number }) => item.memberId === existing);
    expect(manual.manualPin).toBe(true);
    expect(current.results).toEqual([{ source: 'local', result: local }, { source: 'tomtom', result: different },
      { source: 'geoapify', result: { status: 'unavailable' } }]);
    expect(current.currentLatitude).toBe(44);
    const useProposal = (item: typeof current) => request(`/jobs/${item.id}/pin`, 'PUT', { source: 'tomtom', version: item.version });
    expect((await useProposal(manual)).status).toBe(409);
    expect((await useProposal(current)).status).toBe(204);
    expect((await db.query('SELECT latitude, precision_level, geocoding_source FROM member_locations WHERE member_id = $1', [existing])).rows[0])
      .toEqual({ latitude: different.latitude, precision_level: 'confirmed', geocoding_source: 'tomtom' });
    expect((await db.query('SELECT latitude FROM member_locations WHERE member_id = $1', [confirmed])).rows[0].latitude).toBe(44);
  });

  it('discards a running comparison after an address change and move back', async () => {
    const id = await member('Localitate Exemplu', 'house');
    const { batchId } = await start([id]);
    await worker([], async () => {
      await db.query("UPDATE members SET address_city = 'Altă localitate' WHERE id = $1", [id]);
      await db.query("UPDATE members SET address_city = 'Localitate Exemplu' WHERE id = $1", [id]);
      return local;
    }).batch(1);
    const data = await results(batchId);
    expect(data).toMatchObject({ pending: 0, items: [{ state: 'stale', results: null }] });
    const item = data.items[0];
    const apply = await request(`/jobs/${item.id}/pin`, 'PUT', { version: item.version, source: 'local' });
    expect(apply.status).toBe(409);
  });
});
