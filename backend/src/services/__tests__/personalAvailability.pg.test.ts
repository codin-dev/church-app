import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { PersonalAvailabilityService } from '../PersonalAvailabilityService';
import { PersonalAvailabilityRepository } from '../../repositories/PersonalAvailabilityRepository';
import { ScheduleService } from '../ScheduleService';
import { DeliveryEligibility } from '../../repositories/DeliveryEligibility';
import { ScheduleRepository } from '../../repositories/ScheduleRepository';
import { SingingRepository } from '../../repositories/SingingRepository';
import { SingingTeamService } from '../SingingTeamService';
import { localNow, addDays } from '../agendaDates';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
const pg = new ThrowawayPostgres();

describe.skipIf(!binDir)('Personal availability shared by schedule modules', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('alerts only the affected coordinators and applies inclusive dates to both generators', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    const member = await insertMember(db, 'Ana');
    const other = await insertMember(db, 'Dan');
    const leader = await insertMember(db, 'Paul');
    const user = await insertUser(db, 'member@example.com', member);
    const outsider = await insertUser(db, 'other@example.com', other);
    const coordinator = await insertUser(db, 'leader@example.com', leader);
    await db.query("INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE name='admin'", [coordinator]);
    const send = vi.fn(async () => {});
    const service = new PersonalAvailabilityService(new PersonalAvailabilityRepository(), async () => true, send);
    await service.setCoordinator('singing', coordinator);
    await service.setCoordinator('preaching', coordinator);
    await expect(service.setCoordinator('singing', outsider)).rejects.toThrow();
    const day = addDays(localNow().date, 3);
    const end = addDays(day, 1);
    const role = (await db.query("INSERT INTO schedule_role_types (name) VALUES ('Test role') RETURNING id")).rows[0].id;
    const preaching = (await db.query("INSERT INTO schedules(title,start_date,end_date,status) VALUES ('Test',$1,$2,'published') RETURNING id", [day,end])).rows[0].id;
    await db.query("INSERT INTO schedule_slots(schedule_id,slot_date,service_label,role_type_id,member_id) VALUES ($1,$2,'Dimineata',$3,$4)", [preaching,day,role,member]);
    const singing = (await db.query("INSERT INTO singing_schedules(title,start_date,end_date,status) VALUES ('Test',$1,$2,'approved') RETURNING id", [day,end])).rows[0].id;
    const slot = (await db.query("INSERT INTO singing_slots(schedule_id,slot_date,service_label) VALUES ($1,$2,'Seara') RETURNING id", [singing,end])).rows[0].id;
    await db.query("INSERT INTO singing_assignments(slot_id,member_id,team_role) VALUES ($1,$2,'lead')",[slot,member]);
    const result = await service.add(user,day,end);
    expect(result.hasConflicts).toBe(true);
    expect(result.withoutCoordinator).toEqual([]);
    expect(send.mock.calls).toHaveLength(2);
    expect(send.mock.calls).toEqual(expect.arrayContaining([
      expect.arrayContaining([expect.objectContaining({id:'availabilityConflict'}), [expect.objectContaining({id:coordinator})],
        expect.objectContaining({path:'/dashboard/schedules/'+preaching, permission:'manage_schedules'})]),
      expect.arrayContaining([expect.objectContaining({id:'availabilityConflict'}), [expect.objectContaining({id:coordinator})],
        expect.objectContaining({path:'/dashboard/cantari/programari/'+singing, permission:'manage_singing'})]),
    ]));
    expect((await service.add(user,day,end)).hasConflicts).toBe(false);
    expect(send.mock.calls).toHaveLength(2);
    expect((await service.add(outsider,day,end)).hasConflicts).toBe(false);
    expect(send.mock.calls).toHaveLength(2);
    const rows = await new ScheduleRepository().getUnavailabilities([member],day,end);
    expect(rows.map(r => [r.unavailable_date,r.service_label])).toEqual([[day,null],[end,null]]);
    const roster = new SingingRepository();
    await roster.upsert({member_id:member,member_name:'',lead:true,backup:false,organ:false,service_restriction:null});
    const plan = {start:day,end,days:[{dayOfWeek:new Date(day).getUTCDay(),services:['Dimineata']}],lead:1,backup:0,organ:false,exceptions:[]};
    const preview = await new SingingTeamService().preview(plan);
    expect(preview.teams[0].seats[0].candidates).toEqual([]);
    expect(preview.teams[0].unavailable).toEqual([member]);
    const schedules = new ScheduleService();
    expect((await schedules.getSchedule(preaching))?.slots[0]).toMatchObject({ slot_date: day, member_id: member });
    const saved = (await roster.findScheduleById(singing))!;
    expect(saved.assignments[0].member_id).toBe(member);
    saved.config = { teamPlan: { ...plan, days: [{ dayOfWeek: new Date(end).getUTCDay(), services: ['Seara'] }] } };
    const restored = await new SingingTeamService().restore(saved);
    expect(restored.teams[0].seats[0]).toMatchObject({ member, candidates: [] });
    expect(restored.teams[0].unavailable).toEqual([member]);
    const draft = await schedules.createSchedule({
      title: 'Test draft', start_date: day, end_date: end,
      config: { days: plan.days, roleTypes: [{ id: role, name: 'Test', countPerService: 1 }],
        personPool: { [role]: [member] }, rules: {} },
    }, coordinator);
    expect((await schedules.generateSlots(draft.id))?.slots[0]).toMatchObject({ slot_date: day, member_id: null });
    await db.query('UPDATE users SET notify_push=true WHERE id=$1', [coordinator]);
    const delivery = new DeliveryEligibility();
    const job = { channel: 'push', userId: coordinator, deviceId: 1, memberId: leader, permission: 'manage_singing',
      ruleId: 'availabilityConflict', message: { title: 'Test', body: 'Test' } } as const;
    expect(await delivery.allowed(job)).toBe(true);
    await service.setCoordinator('singing', null);
    expect(await delivery.allowed(job)).toBe(false);
    const id = result.absences[0].id;
    await expect(service.remove(outsider,id)).rejects.toThrow();
    expect((await service.list(user)).absences).toHaveLength(1);
    await service.remove(user,id);
    expect((await schedules.generateSlots(draft.id))?.slots[0].member_id).toBe(member);
    expect(await new ScheduleRepository().getUnavailabilities([member],day,end)).toEqual([]);
    await expect(service.add(user,'2027-02-30','2027-02-30')).rejects.toThrow();
    expect((await service.list(outsider)).absences).toHaveLength(1);
  });

  it('does not send alerts for future dates without an assignment or from disabled modules', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    const member = await insertMember(db, 'Elena');
    const user = await insertUser(db, 'member@example.com', member);
    const send = vi.fn(async () => {});
    const service = new PersonalAvailabilityService(new PersonalAvailabilityRepository(), async module => module === 'songs', send);
    const day = addDays(localNow().date, 5);
    expect((await service.add(user,day,day)).hasConflicts).toBe(false);
    expect(send).not.toHaveBeenCalled();
    const disabled = new PersonalAvailabilityService(new PersonalAvailabilityRepository(), async () => false, send);
    expect((await disabled.list(user)).enabled).toBe(false);
    await expect(disabled.add(user,day,day)).rejects.toThrow();
    const unlinked = await insertUser(db, 'unlinked@example.com', null);
    expect((await service.list(unlinked)).enabled).toBe(false);
    await expect(service.add(unlinked,day,day)).rejects.toThrow();
  });
});
