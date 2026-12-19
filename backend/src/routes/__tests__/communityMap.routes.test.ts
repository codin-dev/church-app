import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { binDir, mustRun, ThrowawayPostgres } from '../../test/throwawayPostgres';
import { invalidateAccess } from '../../access/accessCache';
import { config } from '../../config/env';
import { errorHandler } from '../../middleware/errorHandler';
import { mapChanges } from '../../services/MapChanges';
import routes from '../communityMap.routes';

const holder = vi.hoisted(() => ({ pool: null as Pool | null, connection: null as Client | null }));
vi.mock('../../config/database', () => ({
  pool: { connect: () => holder.pool!.connect(), query: (...args: unknown[]) => ((holder.connection ?? holder.pool!).query as (...a: unknown[]) => unknown)(...args) },
}));

const pg = new ThrowawayPostgres();
const map = 'view_community_map';
const precise = 'view_map_locations';
const directory = 'view_members';
const app = express().use(express.json()).use('/map', routes).use(errorHandler);
let server: ReturnType<typeof app.listen>;
let db: Client;
let token: string;
let role: number;
let base: string;
let id: number;

async function grant(...permissions: string[]) {
  await db.query('DELETE FROM role_permissions WHERE role_id = $1', [role]);
  await db.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE name = ANY($2)',
    [role, permissions]);
  invalidateAccess();
}

function request(path: string, name?: string) {
  return fetch(base + path, {
    method: name === undefined ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: name === undefined ? undefined : JSON.stringify({ name }),
  });
}

describe.skipIf(!binDir && !mustRun)('community map access with the live permission store', () => {
  beforeAll(async () => {
    await pg.start('096');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    role = (await db.query("INSERT INTO roles (name, display_name) VALUES ('map_test', 'Map test') RETURNING id")).rows[0].id;
    const userId = (await db.query("INSERT INTO users (email, password) VALUES ('map@example.com', 'unused') RETURNING id")).rows[0].id;
    await db.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [userId, role]);
    token = jwt.sign({ userId, email: 'map@example.com', roles: ['admin'], permissions: [] }, config.jwt.secret);
    const members = await db.query(`
      INSERT INTO members (first_name, last_name, full_name, birth_date, gender, address_city, address_street, address_street_no)
      SELECT 'Test', n::text, 'Test ' || n, '1980-01-01', 'F', 'Example', 'Example', least(n, 6)::text
      FROM generate_series(1, 12) n RETURNING id`);
    id = members.rows[0].id;
    await db.query(`
      INSERT INTO member_locations (member_id, latitude, longitude, precision_level)
      SELECT id, CASE WHEN n <= 5 THEN 45.001 ELSE 46.001 END, 25 + n * 0.001, 'house'
      FROM unnest($1::int[]) WITH ORDINALITY AS people(id, n)`, [members.rows.map(row => row.id)]);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/map';
  }, 60000);

  afterAll(async () => {
    server?.close();
    await pg.stop();
  });

  it('rejects anonymous access', async () => {
    expect((await fetch(base + '/overview')).status).toBe(401);
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('checks each endpoint for permission mask %i', async mask => {
    await grant(...[map, precise, directory].filter((_, bit) => mask & (1 << bit)));
    expect((await request('/overview')).status).toBe(mask & 1 ? 200 : 403);
    for (const response of [await request('/changes'), await request('/points'), await request('/points/' + id), await request('/pins'), await request('/search', 'Test'), await request('/members/' + id)]) {
      expect(response.status).toBe(mask === 7 ? 200 : 403);
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
  });

  it('revokes precise access on the same token and excludes even large single-address groups', async () => {
    await grant(map, precise, directory);
    expect((await request('/pins')).status).toBe(200);
    await grant(map, directory);
    expect((await request('/pins')).status).toBe(403);
    const response = await request('/overview?precise=true');
    expect(await response.json()).toEqual({ success: true, data: {
      cellSizeDegrees: 0.02, cells: [{ x: 1250, y: 2250, count: 5 }], visibleCount: 5,
    } });
  });

  it('distinguishes namesakes and only returns current coordinates when a result is opened', async () => {
    await grant(map, precise, directory);
    holder.connection = db;
    await db.query('BEGIN');
    try {
      const { rows } = await db.query(`
        INSERT INTO members (first_name, last_name, full_name, birth_date, gender, address_city, address_street, address_street_no)
        VALUES ('Test', 'Șir', 'Test Șir', '1980-01-01', 'F', 'Example', 'First', '9'),
               ('Test', 'Șir', 'Test Șir', '1980-01-01', 'F', 'Example', 'Second', '7'),
               ('Test', 'Șir', 'Test Șir', '1980-01-01', 'F', NULL, NULL, NULL)
        RETURNING id`);
      const [street, locality, missing] = rows.map(row => row.id);
      await db.query(`
        INSERT INTO member_locations VALUES ($1, 45, 25, 'street'), ($2, 46, 26, 'locality')`, [street, locality]);
      const search = async () => (await (await request('/search', 'TEST SIR')).json()).data;
      expect(await search()).toMatchObject([
        { id: street, address_street: 'First', precision_level: 'street' },
        { id: locality, address_street: 'Second', precision_level: 'locality' },
        { id: missing, address_street: null, precision_level: null },
      ]);
      expect((await search())[0]).not.toHaveProperty('latitude');
      expect((await request('/search', 'A\0B')).status).toBe(400);
      const details = async (memberId: number) => (await (await request('/members/' + memberId)).json()).data;
      expect(await details(street)).toMatchObject({ category: 'street', latitude: 45, longitude: 25 });
      expect(await details(locality)).toMatchObject({ category: 'locality', latitude: 46, longitude: 26 });
      expect(await details(missing)).toMatchObject({ category: 'missing', latitude: null, longitude: null });
      await db.query("UPDATE members SET address_city = 'Moved' WHERE id = $1", [street]);
      expect(await details(street)).toMatchObject({ category: 'unmatched', latitude: null, longitude: null, job: 'pending' });
    } finally {
      await db.query('ROLLBACK');
      holder.connection = null;
    }
  });

  it('drops old locations on moves and suppresses counts below the threshold', async () => {
    await grant(map, precise, directory);
    holder.connection = db;
    await db.query('BEGIN');
    try {
      await db.query("UPDATE members SET address_city = 'Moved' WHERE id = $1", [id]);
      expect((await (await request('/members/' + id)).json()).data.latitude).toBeNull();
      expect((await (await request('/overview')).json()).data).toMatchObject({ cells: [], visibleCount: 0 });
      await db.query("UPDATE members SET member_status = 'transfer' WHERE id = $1", [id]);
      expect((await request('/members/' + id)).status).toBe(404);
    } finally {
      await db.query('ROLLBACK');
      holder.connection = null;
    }
  });

  it('publishes committed invalidations and keeps names out of the point layer', async () => {
    await grant(map, precise, directory);
    const stop = await mapChanges.listen(holder.pool!);
    try {
      const current = async () => (await (await request('/changes')).json()).data.revision;
      const snapshot = async () => (await (await request('/points')).json()).data;
      const before = await current();
      const original = await snapshot();
      expect(original.points).toHaveLength(12);
      expect(Object.keys(original.points[0]).sort()).toEqual(['households', 'id', 'latitude', 'longitude', 'people', 'uncertain']);
      const change = request('/changes?since=' + before);
      await db.query('BEGIN');
      await db.query("UPDATE members SET address_city = 'Moved' WHERE id = $1", [id]);
      expect(await current()).toBe(before);
      await db.query('COMMIT');
      expect((await (await change).json()).data.revision).not.toBe(before);
      expect((await snapshot()).unplaced).toBe(1);
      expect((await request('/points/' + id)).status).toBe(404);

      const moved = await current();
      await db.query("INSERT INTO member_locations VALUES ($1, 45.001, 25.002, 'confirmed')", [id]);
      await expect.poll(current).not.toBe(moved);
      const shared = (await snapshot()).points[0];
      expect(shared).toMatchObject({ people: 2, households: 2 });
      expect((await (await request('/points/' + id)).json()).data.units).toHaveLength(2);

      const placed = await current();
      await db.query("UPDATE members SET member_status = 'transfer' WHERE id = $1", [id]);
      await expect.poll(current).not.toBe(placed);
      expect((await snapshot()).points[0].people).toBe(1);
    } finally {
      stop();
      await db.query("UPDATE members SET address_city = 'Example', member_status = 'active' WHERE id = $1", [id]);
      await db.query("INSERT INTO member_locations VALUES ($1, 45.001, 25.001, 'house')", [id]);
    }
  });

  function send(path: string, data: unknown, method = 'PUT') {
    return fetch(base + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  it('requires precise directory access for review and edit access for both corrections', async () => {
    for (const permissions of [[map, directory, 'edit_members'], [precise, directory, 'edit_members'],
      [map, precise, 'edit_members'], [map, precise, directory]]) {
      await grant(...permissions);
      expect((await send('/address-quality', {}, 'POST')).status).toBe(permissions.includes('edit_members') ? 403 : 200);
      for (const path of ['pin', 'address']) {
        expect((await send('/members/' + id + '/' + path, {})).status).toBe(403);
      }
    }
  });

  it('assigns each active person to one category and protects manual corrections from stale writes', async () => {
    await grant(map, precise, directory, 'edit_members');
    const list = async (filters = {}) => {
      const response = await send('/address-quality', filters, 'POST');
      expect(response.status).toBe(200);
      return (await response.json()).data;
    };
    const add = async (city: string | null) => (await db.query(`
      INSERT INTO members (first_name, last_name, full_name, birth_date, gender, address_city)
      VALUES ('New', 'Record', 'New Record', '1990-01-01', 'F', $1) RETURNING id`, [city])).rows[0].id;
    const missing = await add(null);
    const pending = await add('Test');
    const street = await add('Test');
    const locality = await add('Test');
    await db.query("INSERT INTO member_locations VALUES ($1, 45, 25, 'street'), ($2, 45, 25, 'locality')", [street, locality]);
    const quality = await list();
    expect(quality.counts).toEqual({ house: 12, street: 1, locality: 1, unmatched: 1, missing: 1 });
    const filtered = await list({ category: 'unmatched', search: 'new record' });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0]).toMatchObject({ id: pending, job: 'pending' });
    const pin = { latitude: 45.7, longitude: 24.9, version: filtered.items[0].version };
    const path = '/members/' + pending;
    for (const latitude of [null, '45', 91, [45]]) {
      expect((await send(path + '/pin', { ...pin, latitude })).status).toBe(400);
    }
    const empty = (await list({ category: 'missing' })).items[0];
    expect((await send('/members/' + missing + '/pin', { ...pin, version: empty.version })).status).toBe(400);
    expect((await send(path + '/pin', pin)).status).toBe(204);
    expect((await send(path + '/pin', pin)).status).toBe(409);
    expect((await db.query('SELECT * FROM geocoding_jobs WHERE member_id = $1', [pending])).rows).toHaveLength(0);
    const confirmed = (await list({ category: 'confirmed' })).items[0];
    expect(confirmed).toMatchObject({ latitude: 45.7, longitude: 24.9, id: pending });
    const address = { address_city: 'Moved', address_street: 'Road', address_street_no: '3',
      address_block_no: '', address_stairway: '', address_floor: 0, address_appartment_no: null };
    expect((await send(path + '/address', { version: confirmed.version, address })).status).toBe(204);
    expect((await send(path + '/pin', { ...pin, version: confirmed.version })).status).toBe(409);
    const moved = (await list({ search: 'Moved' })).items[0];
    expect(moved).toMatchObject({ category: 'unmatched', job: 'pending', latitude: null, address_floor: 0 });
  });
});
