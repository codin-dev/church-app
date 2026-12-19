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
import publicChurchRoutes from '../publicChurch.routes';

const holder = vi.hoisted(() => ({ pool: null as Pool | null, connection: null as Client | null }));
vi.mock('../../config/database', () => ({
  pool: { connect: () => holder.pool!.connect(), query: (...args: unknown[]) => ((holder.connection ?? holder.pool!).query as (...a: unknown[]) => unknown)(...args) },
}));

const pg = new ThrowawayPostgres();
const map = 'view_community_map';
const precise = 'view_map_locations';
const directory = 'view_members';
const app = express().use(express.json()).use('/map', routes).use('/church', publicChurchRoutes).use(errorHandler);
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

function filtered(path: string, filters: Record<string, unknown>) {
  return fetch(base + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(filters),
  });
}

describe.skipIf(!binDir && !mustRun)('community map access with the live permission store', () => {
  beforeAll(async () => {
    await pg.start('100');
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

  it('publishes only the reviewed church pin and removes it when the address changes or an admin hides it', async () => {
    const point = { latitude: 45.1234, longitude: 25.4321 };
    const address = 'Strada Exemplului 12';
    const locality = 'Oraș Fictiv';
    const publicResponse = () => fetch(base.replace(/map$/, 'church') + '/location');
    const publicLocation = async () => {
      const response = await publicResponse();
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      return (await response.json()).data;
    };
    const adminId = (await db.query("INSERT INTO users (email, password) VALUES ('admin-test@example.com', 'unused') RETURNING id")).rows[0].id;
    await db.query("INSERT INTO user_roles SELECT $1, id FROM roles WHERE name = 'admin'", [adminId]);
    const adminToken = jwt.sign({ userId: adminId, email: 'admin-test@example.com' }, config.jwt.secret);
    const churchRequest = (path = '', payload?: object, bearer = adminToken) => fetch(base + '/church-location' + path, {
      method: payload ? 'PUT' : 'GET',
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: payload && JSON.stringify(payload),
    });
    const preview = async () => (await (await churchRequest()).json()).data;

    expect(await publicLocation()).toBeNull();
    await db.query("INSERT INTO church_settings (setting_key, setting_value) VALUES ('church_address', $1), ('church_locality', $2)", [address, locality]);
    expect(await publicLocation()).toEqual({ address, locality, pin: null });

    const version = (await preview()).version;
    expect((await churchRequest('', { version, ...point })).status).toBe(204);
    const publishData = { version: (await preview()).version, published: true };
    await grant(map, precise, directory, 'manage_settings');
    expect((await churchRequest('/publication', publishData, token)).status).toBe(403);
    expect(await publicLocation()).toEqual({ address, locality, pin: null });
    expect((await churchRequest('/publication', publishData)).status).toBe(204);
    expect(await publicLocation()).toEqual({ address, locality, pin: point });

    await db.query("UPDATE church_settings SET setting_value = $1 WHERE setting_key = 'church_address'", [address]);
    expect(await publicLocation()).toEqual({ address, locality, pin: point });

    const previous = await preview();
    await db.query("UPDATE church_settings SET setting_value = 'Altă localitate' WHERE setting_key = 'church_locality'");
    await db.query("UPDATE church_settings SET setting_value = $1 WHERE setting_key = 'church_locality'", [locality]);
    expect(await publicLocation()).toEqual({ address, locality, pin: null });
    expect((await churchRequest('', { ...point, version: previous.version })).status).toBe(409);
    expect((await churchRequest('/publication', { version: (await preview()).version, published: true })).status).toBe(409);
    expect((await churchRequest('', { ...point, version: (await preview()).version })).status).toBe(204);
    expect((await churchRequest('/publication', { version: (await preview()).version, published: true })).status).toBe(204);
    expect((await churchRequest('/publication', { version: (await preview()).version, published: false })).status).toBe(204);
    expect(await publicLocation()).toEqual({ address, locality, pin: null });
    expect(await preview()).toMatchObject({ pin: point, published: false });
    await db.query("DELETE FROM church_settings WHERE setting_key IN ('church_address', 'church_locality', 'church_map_location')");
  });

  it('rejects anonymous access', async () => {
    expect((await fetch(base + '/overview')).status).toBe(401);
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('checks each endpoint for permission mask %i', async mask => {
    await grant(...[map, precise, directory].filter((_, bit) => mask & (1 << bit)));
    expect((await request('/overview')).status).toBe(mask & 1 ? 200 : 403);
    for (const response of [await request('/changes'), await request('/points'), await request('/points/' + id), await filtered('/points', {}),
      await filtered('/points/' + id, {}), await filtered('/nearby', { radius: 50000 }), await filtered('/density/addresses', { x: 5000, y: 9000 }), await request('/pins'), await request('/search', 'Test'), await request('/members/' + id)]) {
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

  it('keeps cohort filters away from aggregate access even when a cell is large enough', async () => {
    await grant(map);
    const original = await (await request('/overview')).json();
    expect(original.data.visibleCount).toBe(5);
    expect(await (await request('/overview?gender=F&minAge=20&tagId=1')).json()).toEqual(original);
    expect((await filtered('/points', { gender: 'F' })).status).toBe(403);
  });

  it('combines filters, preserves shared pin IDs and counts approximate matches as unplaced', async () => {
    await grant(map, precise, directory);
    holder.connection = db;
    await db.query('BEGIN');
    try {
      const tag = (await db.query("INSERT INTO member_tags (name, name_key) VALUES ('Example', 'example-filter') RETURNING id")).rows[0].id;
      const { rows } = await db.query(`
        INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member,
                             address_city, address_street, address_street_no)
        SELECT 'Example', n::text, 'Example ' || n, (current_date - interval '24 years')::date,
               CASE WHEN n = 1 OR n = 4 THEN 'M' ELSE 'F' END,
               n <> 5, CASE WHEN n = 6 THEN 'Other' ELSE 'Filter Example' END, 'Sample', '1'
        FROM generate_series(1, 7) n RETURNING id`);
      const ids = rows.map(row => row.id);
      await db.query(`
        INSERT INTO member_locations (member_id, latitude, longitude, precision_level)
        SELECT id, 47, 21, CASE WHEN n = 3 THEN 'street' ELSE 'house' END
        FROM unnest($1::int[]) WITH ORDINALITY AS people(id, n)`, [ids]);
      await db.query("UPDATE members SET birth_date = (current_date - interval '50 years')::date WHERE id = $1", [ids[6]]);
      await db.query('INSERT INTO member_tag_assignments (member_id, tag_id) SELECT unnest($1::int[]), $2',
        [ids.slice(0, 7), tag]);
      const filters = { minAge: 18, maxAge: 29, gender: 'F', membership: 'registered', locality: 'filter example', tagId: tag };
      const response = await filtered('/points', filters);
      expect(response.status).toBe(200);
      const data = (await response.json()).data;
      expect(data.points).toEqual([{ id: ids[0], latitude: 47, longitude: 21, people: 1, households: 1, uncertain: 0 }]);
      expect(data.unplaced).toBe(1);
      expect(data.options.localities).toEqual(expect.arrayContaining(['Filter Example', 'Other']));
      expect(data.options.tags).toContainEqual({ id: tag, name: 'Example' });
      const { units } = (await (await filtered('/points/' + ids[0], filters)).json()).data;
      expect(units[0].residents.map((resident: { id: number }) => resident.id)).toEqual([ids[1]]);
      expect(units[0].residents[0]).not.toHaveProperty('matches');
      const density = async (x: number, y: number) => filtered('/density/addresses', { ...filters, x, y });
      const inside = await (await density(4200, 9400)).json();
      expect(inside.data).toHaveLength(1);
      expect(inside.data[0].residents).toHaveLength(1);
      expect(inside.data[0].residents[0]).toMatchObject({ id: ids[1], full_name: 'Example 2', address_street: 'Sample' });
      expect(inside.data[0].residents[0]).not.toHaveProperty('latitude');
      expect((await (await density(4201, 9400)).json()).data).toEqual([]);
      expect((await density(4200.5, 9400)).status).toBe(400);
      expect((await filtered('/points', { minAge: 70, maxAge: 18 })).status).toBe(400);
      expect((await filtered('/points', { tagId: '1' })).status).toBe(400);
    } finally {
      await db.query('ROLLBACK');
      holder.connection = null;
    }
  });

  it('invalidates live filters after tag assignments and demographic updates', async () => {
    await grant(map, precise, directory);
    const stop = await mapChanges.listen(holder.pool!);
    const revision = async () => (await (await request('/changes')).json()).data.revision;
    try {
      const tag = (await db.query("INSERT INTO member_tags (name, name_key) VALUES ('Sample', 'sample-filter') RETURNING id")).rows[0].id;
      const before = await revision();
      await db.query('INSERT INTO member_tag_assignments (member_id, tag_id) VALUES ($1, $2)', [id, tag]);
      await expect.poll(revision).not.toBe(before);
      const assigned = await revision();
      await db.query("UPDATE members SET gender = 'M' WHERE id = $1", [id]);
      await expect.poll(revision).not.toBe(assigned);
    } finally {
      stop();
      await db.query("UPDATE members SET gender = 'F' WHERE id = $1", [id]);
      await db.query("DELETE FROM member_tags WHERE name_key = 'sample-filter'");
    }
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

  it('uses the verified church pin and includes members on the 50 km boundary', async () => {
    await grant(map, precise, directory);
    expect((await send('/church-location', { latitude: 0, longitude: 0 })).status).toBe(403);
    await grant(map, precise, directory, 'manage_settings');
    holder.connection = db;
    await db.query('BEGIN');
    try {
      expect((await (await filtered('/nearby', { radius: 20000 })).json()).data.origin).toBeNull();
      expect((await send('/church-location', { latitude: 90, longitude: 0 })).status).toBe(400);
      expect((await send('/church-location', { latitude: 0, longitude: 0 })).status).toBe(204);
      expect((await filtered('/nearby', { radius: 50001 })).status).toBe(400);
      expect((await filtered('/nearby', {})).status).toBe(400);
      const { rows } = await db.query(`
        INSERT INTO members (first_name, last_name, full_name, birth_date, gender, address_city, address_street, address_street_no)
        SELECT 'Example', n::text, 'Example ' || n, '1980-01-01', 'F', 'Sample', 'Sample', n::text
        FROM generate_series(1, 5) n RETURNING id`);
      const [origin, same, edge, outside, estimate] = rows.map(row => row.id);
      const boundary = 50000 * 180 / (Math.PI * 6371008.8);
      await db.query(`
        INSERT INTO member_locations VALUES
          ($1, 0, 0, 'house'), ($2, 0, 0, 'confirmed'), ($3, 0, $6, 'house'),
          ($4, 0, $6 + 0.001, 'house'), ($5, 0, 0, 'street')`, [origin, same, edge, outside, estimate, boundary]);
      const around = await (await filtered('/nearby', { memberId: origin, radius: 50000 })).json();
      expect(around.data.members.map((member: { id: number }) => member.id)).toEqual([same, edge]);
      expect(around.data.members[0].meters).toBe(0);
      expect(around.data.members[1].meters).toBeCloseTo(50000, 5);
      expect(around.data.excluded).toBe(1);
      expect((await filtered('/nearby', { memberId: estimate, radius: 50000 })).status).toBe(400);
      const church = await (await filtered('/nearby', { radius: 50000 })).json();
      expect(church.data.origin).toEqual({ latitude: 0, longitude: 0, name: null });
      expect(church.data.members.map((member: { id: number }) => member.id)).toEqual([origin, same, edge]);
      expect((await (await request('/members/' + outside)).json()).data)
        .toMatchObject({ churchDistanceMeters: null, beyondChurchRadius: true });
    } finally {
      await db.query('ROLLBACK');
      holder.connection = null;
    }
  });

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
