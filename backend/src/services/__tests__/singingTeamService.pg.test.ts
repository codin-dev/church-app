import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { SingingRepository } from '../../repositories/SingingRepository';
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
