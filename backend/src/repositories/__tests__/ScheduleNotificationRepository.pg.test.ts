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
    await pg.start('087');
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

  it('applies the singing rule per member for a whole schedule', async () => {
    const lead = await insertMember(db, 'Ioana');
    const floating = await insertMember(db, 'Elena');
    const sub = await insertMember(db, 'Maria');
    const group = (await db.query(`INSERT INTO singing_groups (name) VALUES ('Trupa C') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO singing_group_members (singing_group_id, member_id, voice_type) VALUES ($1, $2, 'lead')`, [group, lead]);
    await db.query(`INSERT INTO singing_group_members (singing_group_id, member_id, voice_type, is_floating, service_restriction) VALUES ($1, $2, 'backup', true, 'Dimineata')`, [group, floating]);
    const schedule = (await db.query(
      `INSERT INTO singing_group_schedules (title, start_date, end_date, status) VALUES ('S', '2026-11-01', '2027-01-31', 'published') RETURNING id`)).rows[0].id;
    const slot = (await db.query(
      `INSERT INTO singing_group_slots (schedule_id, slot_date, service_label, singing_group_id) VALUES ($1, '2026-12-06', 'Seara', $2) RETURNING id`, [schedule, group])).rows[0].id;
    await db.query(`INSERT INTO singing_group_slot_overrides (slot_id, original_member_id, replacement_member_id) VALUES ($1, $2, $3)`, [slot, lead, sub]);

    const current = await repository.currentAssignments('singing', schedule, TODAY);
    expect([...current.keys()]).toEqual([sub]);
    expect(current.get(sub)).toEqual([{ date: '2026-12-06', service: 'Seara', kind: 'singing', role: 'Cântări – Trupa C', roleKey: `g:${group}` }]);
    expect(await repository.publishedSingingScheduleIdsWithGroup(group, TODAY)).toEqual([schedule]);
  });

  it('a renamed group is not a change: what was told still matches by id', async () => {
    const singer = await insertMember(db, 'Sara');
    const group = (await db.query(`INSERT INTO singing_groups (name) VALUES ('Trupa D') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO singing_group_members (singing_group_id, member_id, voice_type) VALUES ($1, $2, 'lead')`, [group, singer]);
    const schedule = (await db.query(
      `INSERT INTO singing_group_schedules (title, start_date, end_date, status) VALUES ('S', '2026-11-01', '2027-01-31', 'published') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO singing_group_slots (schedule_id, slot_date, service_label, singing_group_id) VALUES ($1, '2026-12-20', 'Dimineata', $2)`, [schedule, group]);
    const before = await repository.currentAssignments('singing', schedule, TODAY);
    await repository.recordChanges('singing', schedule, [{ memberId: singer, added: before.get(singer)!, removed: [] }]);
    await db.query(`UPDATE singing_groups SET name = 'Trupa Nouă' WHERE id = $1`, [group]);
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
