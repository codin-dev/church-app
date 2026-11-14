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
import { MySchedulesRepository } from '../MySchedulesRepository';

const pg = new ThrowawayPostgres();
let db: Client;
const TODAY = '2026-12-01';

async function member(first: string): Promise<number> {
  return (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender) VALUES ($1::text, 'Exemplu', $1::text || ' Exemplu', '1980-01-01', 'M') RETURNING id`,
    [first])).rows[0].id;
}

async function preachingSchedule(status: string): Promise<number> {
  return (await db.query(
    `INSERT INTO schedules (title, start_date, end_date, status) VALUES ('P', '2026-11-01', '2027-01-31', $1) RETURNING id`, [status])).rows[0].id;
}

async function singingSchedule(status: string): Promise<number> {
  return (await db.query(
    `INSERT INTO singing_group_schedules (title, start_date, end_date, status) VALUES ('S', '2026-11-01', '2027-01-31', $1) RETURNING id`, [status])).rows[0].id;
}

describe.skipIf(!binDir)('MySchedulesRepository', () => {
  beforeAll(async () => {
    await pg.start('999');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  }, 120000);
  afterAll(() => pg.stop());

  it('returns the member\'s own future dates of published preaching schedules only', async () => {
    const ana = await member('Ana');
    const other = await member('Dan');
    const role = (await db.query(`INSERT INTO schedule_role_types (name) VALUES ('Predică') RETURNING id`)).rows[0].id;
    const published = await preachingSchedule('published');
    const draft = await preachingSchedule('draft');
    const slot = (scheduleId: number, date: string, memberId: number) => db.query(
      `INSERT INTO schedule_slots (schedule_id, slot_date, service_label, role_type_id, member_id) VALUES ($1, $2, 'Dimineata', $3, $4)`,
      [scheduleId, date, role, memberId]);
    await slot(published, '2026-12-06', ana);
    await slot(published, '2026-11-15', ana);
    await slot(draft, '2026-12-13', ana);
    await slot(published, '2026-12-20', other);

    expect(await new MySchedulesRepository().preachingEntries(ana, TODAY)).toEqual([
      { date: '2026-12-06', service: 'Dimineata', kind: 'preaching', role: 'Predică', roleKey: `rt:${role}` },
    ]);
    expect((await new MySchedulesRepository().preachingEntries(ana, '2026-09-01', TODAY)).map(e => e.date)).toEqual(['2026-11-15']);
    const both = { preaching: true, singing: true };
    expect(await new MySchedulesRepository().servedBefore(ana, TODAY, both)).toBe(true);
    expect(await new MySchedulesRepository().servedBefore(ana, TODAY, { preaching: false, singing: true })).toBe(false);
    expect(await new MySchedulesRepository().servedBefore(ana, '2026-11-15', both)).toBe(false);
    expect(await new MySchedulesRepository().servedBefore(other, TODAY, both)).toBe(false);
  });

  it('returns group, replacement and extra singing candidates from published schedules only', async () => {
    const singer = await member('Ioana');
    const replacement = await member('Maria');
    const extra = await member('Elena');
    const group = (await db.query(`INSERT INTO singing_groups (name) VALUES ('Trupa A') RETURNING id`)).rows[0].id;
    await db.query(
      `INSERT INTO singing_group_members (singing_group_id, member_id, voice_type, is_floating, service_restriction) VALUES ($1, $2, 'lead', true, 'Dimineata')`,
      [group, singer]);
    const published = await singingSchedule('published');
    const draft = await singingSchedule('draft');
    const slotIn = async (scheduleId: number, date: string) => (await db.query(
      `INSERT INTO singing_group_slots (schedule_id, slot_date, service_label, singing_group_id) VALUES ($1, $2, 'Dimineata', $3) RETURNING id`,
      [scheduleId, date, group])).rows[0].id;
    const first = await slotIn(published, '2026-12-06');
    const second = await slotIn(published, '2026-12-13');
    await slotIn(draft, '2026-12-20');
    await db.query(`INSERT INTO singing_group_slot_overrides (slot_id, original_member_id, replacement_member_id) VALUES ($1, $2, $3)`, [second, singer, replacement]);
    await db.query(`INSERT INTO singing_group_slot_extras (slot_id, member_id) VALUES ($1, $2)`, [first, extra]);

    const repository = new MySchedulesRepository();
    const rows = await repository.singingCandidates(singer, TODAY);
    expect(rows.map(r => [r.slot_date, r.via, r.overridden, r.is_floating, r.service_restriction, r.group_name])).toEqual([
      ['2026-12-06', 'group', false, true, 'Dimineata', 'Trupa A'],
      ['2026-12-13', 'group', true, true, 'Dimineata', 'Trupa A'],
    ]);
    expect((await repository.singingCandidates(replacement, TODAY)).map(r => [r.slot_date, r.via])).toEqual([['2026-12-13', 'replacement']]);
    expect((await repository.singingCandidates(extra, TODAY)).map(r => [r.slot_date, r.via])).toEqual([['2026-12-06', 'extra']]);
    expect(await repository.singingCandidates(singer, '2026-09-01', TODAY)).toEqual([]);
    expect((await repository.singingCandidates(singer, TODAY, '2026-12-10')).map(r => r.slot_date)).toEqual(['2026-12-06']);
    const singingOnly = { preaching: false, singing: true };
    for (const memberId of [singer, replacement, extra]) expect(await repository.servedBefore(memberId, '2026-12-14', singingOnly)).toBe(true);
    expect(await repository.servedBefore(replacement, '2026-12-13', singingOnly)).toBe(false);
    expect(await repository.servedBefore(singer, '2026-12-06', singingOnly)).toBe(false);
  });

  it('finds the member behind an account, or none', async () => {
    const ana = await member('Paula');
    const linked = (await db.query(`INSERT INTO users (email, password, member_id, is_active) VALUES ('p@example.test', 'x', $1, true) RETURNING id`, [ana])).rows[0].id;
    const staff = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('s@example.test', 'x', true) RETURNING id`)).rows[0].id;
    const repository = new MySchedulesRepository();
    expect(await repository.memberIdForUser(linked)).toBe(ana);
    expect(await repository.memberIdForUser(staff)).toBeNull();
  });
});
