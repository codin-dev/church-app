import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember } from '../../test/pgFixtures';
import { ScheduleNotificationRepository } from '../ScheduleNotificationRepository';
import { diffAssignments } from '../../services/scheduleReconcile';

const pg = new ThrowawayPostgres();
let db: Client;
const TODAY = '2026-12-01';
const repository = new ScheduleNotificationRepository();

describe.skipIf(!binDir)('ScheduleNotificationRepository', () => {
  beforeAll(async () => {
    await pg.start('999');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  }, 120000);
  afterAll(() => pg.stop());

  it('lists future dates per active member of a published preaching schedule, nothing for a draft', async () => {
    const ana = await insertMember(db, 'Ana');
    const gone = await insertMember(db, 'Dan');
    await db.query(`UPDATE members SET member_status = 'transfer' WHERE id = $1`, [gone]);
    const role = (await db.query(`INSERT INTO schedule_role_types (name) VALUES ('Îndemn') RETURNING id`)).rows[0].id;
    const schedule = async (status: string) => (await db.query(
      `INSERT INTO schedules (title, start_date, end_date, status) VALUES ('P', '2026-11-01', '2027-01-31', $1) RETURNING id`, [status])).rows[0].id;
    const published = await schedule('published');
    const draft = await schedule('draft');
    for (const [id, date, member] of [[published, '2026-12-06', ana], [published, '2026-11-20', ana], [published, '2026-12-13', gone], [draft, '2026-12-06', ana]] as const) {
      await db.query(`INSERT INTO schedule_slots (schedule_id, slot_date, service_label, role_type_id, member_id) VALUES ($1, $2, 'Seara', $3, $4)`, [id, date, role, member]);
    }

    expect(await repository.currentAssignments('preaching', published, TODAY)).toEqual(new Map([
      [ana, [{ date: '2026-12-06', service: 'Seara', kind: 'preaching', role: 'Îndemn', roleKey: `rt:${role}` }]],
    ]));
    expect((await repository.currentAssignments('preaching', draft, TODAY)).size).toBe(0);
  });

  it('notifies only the assigned singer and keeps the same role after a roster edit', async () => {
    const singer = await insertMember(db, 'Sara');
    const schedule = (await db.query(
      `INSERT INTO singing_schedules (title, start_date, end_date, status) VALUES ('S', '2026-11-01', '2027-01-31', 'published') RETURNING id`)).rows[0].id;
    const slot = (await db.query(
      `INSERT INTO singing_slots (schedule_id, slot_date, service_label) VALUES ($1, '2026-12-20', 'Dimineata') RETURNING id`, [schedule])).rows[0].id;
    await db.query("INSERT INTO singing_assignments(slot_id,member_id,team_role) VALUES ($1,$2,'lead')", [slot,singer]);
    const before = await repository.currentAssignments('singing', schedule, TODAY);
    expect([...before.keys()]).toEqual([singer]);
    expect(before.get(singer)![0].roleKey).toBe('team:voice');
    await repository.recordChanges('singing', schedule, [{ memberId: singer, added: before.get(singer)!, removed: [] }]);
    await db.query('INSERT INTO singers(member_id,lead,backup) VALUES ($1,false,true)',[singer]);
    const now = await repository.currentAssignments('singing', schedule, TODAY);
    const told = await repository.toldAssignments('singing', schedule, TODAY);
    expect(diffAssignments(now, told)).toEqual([]);
  });

  it('records what was told and forgets it again', async () => {
    const member = await insertMember(db, 'Paula');
    const entry = { date: '2026-12-06', service: 'Dimineata', kind: 'preaching' as const, role: 'Predică', roleKey: 'rt:1' };
    const later = { ...entry, date: '2026-12-13' };
    await repository.recordChanges('preaching', 99, [{ memberId: member, added: [entry, later], removed: [] }]);
    await repository.recordChanges('preaching', 99, [{ memberId: member, added: [], removed: [entry] }]);
    expect(await repository.toldAssignments('preaching', 99, TODAY)).toEqual(new Map([[member, [later]]]));
    expect((await repository.toldAssignments('singing', 99, TODAY)).size).toBe(0);
    await repository.forgetSchedule('preaching', 99);
    expect((await repository.toldAssignments('preaching', 99, TODAY)).size).toBe(0);
  });
});
