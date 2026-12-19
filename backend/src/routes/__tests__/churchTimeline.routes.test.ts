import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { invalidateAccess } from '../../access/accessCache';
import { config } from '../../config/env';
import { errorHandler } from '../../middleware/errorHandler';
import { binDir, MIGRATIONS, mustRun, ThrowawayPostgres } from '../../test/throwawayPostgres';
import routes from '../churchTimeline.routes';

const holder = vi.hoisted(() => ({ pool: null as Pool | null }));
vi.mock('../../config/database', () => ({ pool: { query: (...args: unknown[]) =>
  (holder.pool!.query as (...a: unknown[]) => unknown)(...args) } }));

const pg = new ThrowawayPostgres();
const app = express().use('/timeline', routes).use(errorHandler);
let server: ReturnType<typeof app.listen>;
let base: string;
let token: string;
let role: number;
let ids: number[];

async function grant(...permissions: string[]) {
  await holder.pool!.query('DELETE FROM role_permissions WHERE role_id = $1', [role]);
  await holder.pool!.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE name = ANY($2)',
    [role, permissions]);
  invalidateAccess();
}

function request(path: string) {
  return fetch(base + path, { headers: { Authorization: 'Bearer ' + token } });
}

async function data(path: string) {
  const response = await request(path);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return (await response.json()).data;
}

describe.skipIf(!binDir && !mustRun)('church timeline with recorded events and effective member dates', () => {
  beforeAll(async () => {
    await pg.start('097');
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    role = (await db.query("INSERT INTO roles (name, display_name) VALUES ('timeline_test', 'Timeline test') RETURNING id")).rows[0].id;
    const userId = (await db.query("INSERT INTO users (email, password) VALUES ('timeline@example.com', 'unused') RETURNING id")).rows[0].id;
    await db.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [userId, role]);
    token = jwt.sign({ userId, email: 'timeline@example.com', roles: ['admin'], permissions: [] }, config.jwt.secret);

    const { rows } = await db.query(`
      INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, member_since, member_status, left_date, deleted)
      VALUES
        ('Ada', 'Example', 'Ada Example', '1980-01-01', 'F', true, '2019-01-01', 'manual', '2023-02-01', false),
        ('Dan', 'Example', 'Dan Example', '1980-01-01', 'M', true, '2022-05-01', 'active', NULL, false),
        ('Legacy', 'Example', 'Legacy Example', '1980-01-01', 'F', true, NULL, 'transfer', NULL, false),
        ('Known', 'Example', 'Known Example', '1980-01-01', 'F', true, '2019-04-04', 'transfer', '2024-06-10', false),
        ('Fallback', 'Example', 'Fallback Example', '1980-01-01', 'F', true, '2019-04-17', 'manual', NULL, false),
        ('Deleted', 'Example', 'Deleted Example', '1980-01-01', 'F', true, '2022-02-02', 'active', NULL, true),
        ('Dependent', 'Example', 'Dependent Example', '1980-01-01', 'F', false, '2022-03-03', 'active', NULL, false)
      RETURNING id`);
    ids = rows.map(row => row.id);
    await db.query(`
      CREATE TABLE pgmigrations (name text NOT NULL, run_on timestamp NOT NULL);
      INSERT INTO pgmigrations VALUES ('092_member_status_history', '2024-06-10 15:00:01');
    `);
    await db.query(`
      INSERT INTO member_status_history (member_id, status, effective_date, created_at)
      VALUES ($1, 'transfer', '2001-01-01', '2024-06-10 15:00:00'),
             ($2, 'transfer', '2024-06-10', '2024-06-10 00:00:00')`, [ids[2], ids[3]]);
    await db.query(readFileSync(join(MIGRATIONS, '097_timeline_status_date_provenance.sql'), 'utf8'));
    await db.query(`
      INSERT INTO member_status_history (member_id, status, effective_date, created_at)
      VALUES ($1, 'transfer', '2021-01-01', '2025-01-01'),
             ($1, 'transfer', '2020-12-31', '2025-01-02'),
             ($1, 'excluded', '2021-06-01', '2025-01-03'),
             ($1, 'active', '2022-04-01', '2025-01-04'),
             ($1, 'active', '2022-04-02', '2025-01-05'),
             ($1, 'manual', '2023-02-01', '2025-01-06'),
             ($2, 'transfer', '2021-03-01', '2025-01-01'),
             ($2, 'active', '2022-05-01', '2025-01-02')`, [ids[0], ids[1]]);
    await db.query(`
      INSERT INTO events (event_type, event_date, baptism_names, baptism_count,
        blessing_child_name, blessing_parents_names, wedding_bride_name, wedding_groom_name,
        ordination_person_name, ordination_role, funeral_deceased_name)
      VALUES ('baptism', '2022-01-01', E'Unknown One\\nUnknown Two', 2, NULL, NULL, 'Stale', NULL, NULL, NULL, NULL),
             ('blessing', '2022-02-01', NULL, NULL, 'Sample Child', 'Sample Parents', NULL, NULL, NULL, NULL, NULL),
             ('wedding', '2022-03-01', NULL, NULL, NULL, NULL, 'Sample Bride', 'Sample Groom', NULL, NULL, NULL),
             ('ordination', '2022-05-01', NULL, NULL, NULL, NULL, NULL, NULL, 'Sample Ordained', 'diacon', NULL),
             ('funeral', '2022-12-01', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Sample Deceased'),
             ('funeral', '2999-12-01', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Sample Planned')`);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/timeline';
  }, 60000);

  afterAll(async () => {
    server?.close();
    await pg.stop();
  });

  it('uses the live permissions of each source for years, totals, entries and undated records', async () => {
    expect((await fetch(base + '/years')).status).toBe(401);
    await grant();
    for (const path of ['/years', '/years/2022', '/undated']) {
      expect((await request(path)).status).toBe(403);
    }
    await grant('view_events');
    const eventYear = await data('/years/2022');
    expect(eventYear.totals.total).toBe(5);
    expect(eventYear.undatedCount).toBe(0);
    expect(eventYear.coverage.map((row: { source: string }) => row.source)).toEqual(['event_register']);
    expect(eventYear.entries.every((entry: { memberId: number | null }) => entry.memberId === null)).toBe(true);
    expect((await data('/years')).years).toEqual([{ year: 2022, total: 5 }]);
    expect((await data('/undated')).entries).toEqual([]);

    await grant('view_members');
    const memberYear = await data('/years/2022');
    expect(memberYear.totals).toEqual({ total: 2, byKind: { return: 2 } });
    expect(memberYear.entries.map((entry: { memberId: number }) => entry.memberId)).toEqual(ids.slice(0, 2));
    expect(memberYear.coverage.map((row: { source: string }) => row.source)).toEqual(['membership']);
  });

  it('uses effective dates, folds status corrections and avoids duplicating a return as an arrival', async () => {
    await grant('view_members', 'view_events');
    expect((await data('/years/2020')).entries).toMatchObject([
      { kind: 'departure', date: '2020-12-31', memberId: ids[0], departureStatus: 'transfer' },
    ]);
    expect((await data('/years/2021')).entries.map((entry: { memberId: number }) => entry.memberId)).toEqual([ids[1]]);
    const { entries, totals } = await data('/years/2022');
    expect(totals).toEqual({ total: 7, byKind: { return: 2, baptism: 1, blessing: 1, wedding: 1, ordination: 1, funeral: 1 } });
    expect(entries.filter((entry: { kind: string }) => entry.kind === 'return')).toMatchObject([
      { date: '2022-04-02', memberId: ids[0] }, { date: '2022-05-01', memberId: ids[1] },
    ]);
    expect(entries[0]).toMatchObject({
      kind: 'baptism', date: '2022-01-01', baptismCount: 2, memberId: null,
      participants: [{ role: 'baptism_names', name: 'Unknown One\nUnknown Two' }],
    });
    expect((await data('/years/2023')).entries).toMatchObject([{ kind: 'departure', memberId: ids[0] }]);
  });

  it('reports absent and unverified dates separately and leaves empty years empty', async () => {
    await grant('view_members', 'view_events');
    const unknown = await data('/undated');
    expect(unknown.total).toBe(3);
    expect(unknown.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ memberId: ids[2], kind: 'departure', date: null, dateIssue: 'unverified' }),
      expect.objectContaining({ memberId: ids[2], kind: 'arrival', date: null, dateIssue: 'missing' }),
      expect.objectContaining({ memberId: ids[4], kind: 'departure', date: null, dateIssue: 'missing' }),
    ]));
    expect((await data('/undated?page=2')).entries).toEqual([]);
    expect((await data('/years/2024')).entries).toMatchObject([
      { memberId: ids[3], kind: 'departure', date: '2024-06-10' },
    ]);
    const empty = await data('/years/2001');
    expect(empty.entries).toEqual([]);
    expect(empty.undatedCount).toBe(3);
    expect(empty.coverageState).toBe('incomplete');
    expect(empty.coverage.every((row: { status: string }) => row.status === 'outside_recorded_range')).toBe(true);
    expect((await request('/years/not-a-year')).status).toBe(400);
    expect((await request('/undated?page=-1')).status).toBe(400);
  });
});
