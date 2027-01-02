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

  it('replaces only the current draft and can regenerate it repeatedly before approval', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    const user = await insertUser(db, 'leader@example.com', null);
    const singer = await insertMember(db, 'Ana');
    const repo = new SingingRepository();
    await repo.upsert({ member_id: singer, member_name: '', lead: true, backup: false, organ: true, service_restriction: null });
    const service = new SingingTeamService();
    const plan = { start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Seara'] }],
      lead: 1, backup: 0, organ: false, exceptions: [] };
    const data = { plan, title: 'First', version: '', selections: [[singer]] };
    const { id } = await service.save(data, user);
    const read = async () => (await repo.findScheduleById(id))!;
    const original = await read();
    const next = { ...plan, start: '2027-01-10', end: '2027-01-10', lead: 0, organ: true, primaryOrganistId: singer };
    const update = { ...data, regenerate: true, title: 'Second', plan: next, version: original.updated_at.toISOString() };
    await service.preview(next);
    await expect(service.save({ ...update, selections: [[]] }, user, id)).rejects.toThrow();
    expect(await read()).toEqual(original);
    await service.save(update, user, id);
    const changed = await read();
    expect(changed).toMatchObject({ title: 'Second', config: { teamPlan: next }, start_date: next.start, end_date: next.end,
      slots: [{ slot_date: next.start }], assignments: [{ member_id: singer, team_role: 'organLead' }] });
    await expect(service.save(update, user, id)).rejects.toThrow();
    await service.save({ ...data, regenerate: true, version: changed.updated_at.toISOString() }, user, id);
    expect((await read()).config.teamPlan).toEqual(plan);
    expect(await repo.findAllSchedules()).toHaveLength(1);
    await repo.updateScheduleStatus(id, 'approved');
    const approved = await read();
    await expect(service.save({ ...update, version: approved.updated_at.toISOString() }, user, id)).rejects.toThrow();
    expect(await read()).toEqual(approved);
  });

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

  it('uses the saved singer selection for preview, draft edits and regeneration', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    const user = await insertUser(db, 'leader@example.com', null);
    const voice = await insertMember(db, 'Ana Exemplu');
    const accompanist = await insertMember(db, 'Dan Exemplu');
    const repo = new SingingRepository();
    for (const id of [voice, accompanist]) await repo.upsert({
      member_id: id, member_name: '', lead: id === voice, backup: false, organ: id === accompanist, service_restriction: null,
    });
    const service = new SingingTeamService();
    const basePlan = {
      start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Seara'] }],
      lead: 1, backup: 0, organ: true, exceptions: [],
    };
    const plan = { ...basePlan, singerIds: [voice] };
    expect((await service.preview(basePlan)).people.map(p => p.id)).toEqual([voice, accompanist]);
    const preview = await service.preview(plan);
    expect(preview.people.map(p => p.id)).toEqual([voice]);
    expect(preview.teams[0].seats).toMatchObject([
      { member: voice, candidates: [voice] }, { member: null, candidates: [], reason: 'Nicio persoană selectată nu are acest rol.' },
    ]);
    await expect(service.preview({ ...plan, singerIds: [] })).rejects.toThrow();
    await expect(service.preview({ ...plan, singerIds: [0] })).rejects.toThrow();
    const data = { plan, title: 'Test', version: '', selections: [[voice, null]] };
    await expect(service.save({ ...data, selections: [[voice, accompanist]] }, user)).rejects.toThrow();
    const { id } = await service.save(data, user);
    const saved = (await repo.findScheduleById(id))!;
    expect(saved.config.teamPlan).toEqual(plan);
    expect((await service.restore(saved)).people.map(p => p.id)).toEqual([voice]);

    const update = { ...data, plan: basePlan, selections: [[voice, accompanist]], version: saved.updated_at.toISOString() };
    await expect(service.save(update, user, id)).rejects.toThrow();
    await service.save({ ...update, regenerate: true }, user, id);
    const regenerated = (await repo.findScheduleById(id))!;
    expect(regenerated.config.teamPlan).toEqual(basePlan);
    expect((await service.restore(regenerated)).teams[0].seats.map(s => s.member)).toEqual([voice, accompanist]);
    expect(await repo.singers()).toHaveLength(2);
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
