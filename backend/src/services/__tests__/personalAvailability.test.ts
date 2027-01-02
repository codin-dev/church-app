import { describe, expect, it, vi } from 'vitest';
import { defaults } from '../approvalRules';
import { addDays, localNow } from '../agendaDates';
import { PersonalAvailabilityService } from '../PersonalAvailabilityService';
import type { PersonalAvailabilityRepository, AvailabilityConflict } from '../../repositories/PersonalAvailabilityRepository';

vi.mock('../scheduleChangeHooks', () => ({ scheduleWrite: (action: () => Promise<unknown>) => action() }));
vi.mock('../notifications/rules', async importOriginal => ({
  ...await importOriginal<typeof import('../notifications/rules')>(),
  readRules: async () => ({ rules: defaults, group: true }),
}));

function setup(conflicts: AvailabilityConflict[]) {
  const repository = {
    member: vi.fn(async () => ({id:1,name:'Ana Exemplu'})),
    list: vi.fn(async () => []),
    add: vi.fn(async () => undefined),
    remove: vi.fn(async () => false),
    conflicts: vi.fn(async () => conflicts),
    coordinatorId: vi.fn(async kind => kind === 'singing' ? 10 : 20),
    candidates: vi.fn(async kind => [{id:kind === 'singing' ? 10 : 20, memberId:2, name:'Dan Exemplu', push:true,email:null,phone:null}]),
    setCoordinator: vi.fn(async () => undefined),
  };
  const send = vi.fn(async () => {});
  const service = new PersonalAvailabilityService(repository as unknown as PersonalAvailabilityRepository, async () => true, send);
  return { service, repository, send };
}

const day = addDays(localNow().date, 3);

describe('Personal availability', () => {
  it('saves one shared period and alerts only the leaders of affected saved schedules', async () => {
    const {service,repository,send} = setup([
      {kind:'singing',scheduleId:2,date:day,service:'Dimineata'},
      {kind:'singing',scheduleId:2,date:day,service:'Seara'},
      {kind:'preaching',scheduleId:3,date:day,service:'Seara'},
    ]);
    const result = await service.add(42,day,day);
    expect(repository.member).toHaveBeenCalledWith(42);
    expect(repository.add).toHaveBeenCalledExactlyOnceWith(1,42,day,day);
    expect(repository.conflicts).toHaveBeenCalledWith(1,day,day,['singing','preaching']);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({id:'availabilityConflict',
      body:expect.stringContaining('cântări pe ' + day.split('-').reverse().join('.'))}),
      [expect.objectContaining({id:10})],expect.objectContaining({path:'/dashboard/cantari/programari/2',permission:'manage_singing'}));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({id:'availabilityConflict'}),
      [expect.objectContaining({id:20})],expect.objectContaining({path:'/dashboard/schedules/3',permission:'manage_schedules'}));
    expect(result).toEqual({hasConflicts:true,withoutCoordinator:[],absences:[]});
  });

  it('does not send alerts without an actual conflict', async () => {
    const {service,send} = setup([]);
    expect((await service.add(42,day,day)).hasConflicts).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('reports an unconfigured coordinator and restricts writes to the authenticated member', async () => {
    const {service,repository,send} = setup([{kind:'singing',scheduleId:2,date:day,service:'Seara'}]);
    repository.candidates.mockResolvedValue([]);
    expect((await service.add(42,day,day)).withoutCoordinator).toEqual(['singing']);
    expect(send).not.toHaveBeenCalled();
    await expect(service.remove(42,55)).rejects.toThrow();
    expect(repository.remove).toHaveBeenCalledWith(1,55);
    await expect(service.setCoordinator('singing',99)).rejects.toThrow();
    expect(repository.setCoordinator).not.toHaveBeenCalled();
  });

  it('rejects invalid and past date ranges without writes', async () => {
    const {service,repository} = setup([]);
    await expect(service.add(42,'2027-02-30','2027-02-30')).rejects.toThrow();
    await expect(service.add(42,addDays(localNow().date,-1),day)).rejects.toThrow();
    await expect(service.add(42,day,addDays(day,366))).rejects.toThrow();
    expect(repository.add).not.toHaveBeenCalled();
  });
});
