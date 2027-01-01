import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { SingingRepository } from '../../repositories/SingingRepository';
import { SingingService } from '../SingingService';
import { SingingTeamService } from '../SingingTeamService';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

const pg = new ThrowawayPostgres();
describe.skipIf(!binDir)('individual singing schedules', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('uses member gender internally for the preview and keeps manual selections intact', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    const user = await insertUser(db, 'leader@example.com', null);
    const primary = await insertMember(db, 'Dan');
    const lead = await insertMember(db, 'Paul');
    const alternative = await insertMember(db, 'Ana');
    await db.query("UPDATE members SET gender = 'F' WHERE id = $1", [alternative]);
    const singers = new SingingService();
    for (const id of [primary, lead, alternative]) await singers.saveSinger({
      member_id: id, member_name: '', lead: id !== primary, backup: false, organ: id === primary, service_restriction: null,
    });
    const plan = {
      start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Seara'] }],
      lead: 1, backup: 0, organ: true, primaryOrganistId: primary, exceptions: [],
    };
    const service = new SingingTeamService();
    const preview = await service.preview(plan);
    expect(preview.teams[0].seats.map(s => s.member)).toEqual([alternative, primary]);
    for (const person of [...preview.people, ...await singers.singers()]) expect(person).not.toHaveProperty('gender');
    const selections = [[lead, primary]];
    const { id } = await service.save({ plan, title: 'Test', version: '', selections }, user);
    const restored = await service.restore((await singers.getSchedule(id))!);
    expect(restored.teams.map(t => t.seats.map(s => s.member))).toEqual(selections);
  });

  it('previews without writes, validates edits and saves a draft atomically', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    const user = await insertUser(db, 'singer@example.com', null);
    const a = await insertMember(db, 'Ana');
    const b = await insertMember(db, 'Dan');
    const repo = new SingingRepository();
    const service = new SingingTeamService();
    for (const id of [a, b]) await repo.upsert({
      member_id: id, member_name: '', lead: true, backup: false, organ: true, service_restriction: null,
    });
    const plan = {
      start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Dimineata','Seara'] }],
      lead: 1, backup: 0, organ: true, primaryOrganistId: a,
      exceptions: [{ id: a, date: '2027-01-03', service: 'Seara' }],
    };
    const preview = await service.preview(plan);
    expect(preview.teams[1].seats.every(s => !s.candidates.includes(a))).toBe(true);
    expect(await repo.findAllSchedules()).toHaveLength(0);
    const data = { plan, title: 'Test', version: '', selections: [[b,a],[b,null]] };
    const { id } = await service.save(data, user);
    const saved = (await repo.findScheduleById(id))!;
    const restored = await service.restore(saved);
    expect(restored.teams[0].seats[1]).toMatchObject({ role: 'organLead', member: a, primary: a });
    expect(restored.teams.map(t => t.seats.map(s => s.member))).toEqual(data.selections);
    const version = saved.updated_at.toISOString();
    await expect(service.save({ ...data, version, selections: [[a,a],[b,null]] },user,id)).rejects.toThrow();
    await service.save({ ...data, version, selections: [[a,b],[null,b]] },user,id);
    await expect(service.save({ ...data, version },user,id)).rejects.toThrow();
    expect((await repo.findScheduleById(id))!.assignments).toHaveLength(3);
    await repo.updateScheduleStatus(id,'published');
    await expect(service.save({ ...data, version },user,id)).rejects.toThrow();
  });
});
