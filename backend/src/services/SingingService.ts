import { Singer, SingingRepository } from '../repositories/SingingRepository';
import { ValidationError } from '../utils/errors';
import { ScheduleChangeHooks, scheduleChangeHooks, scheduleWrite } from './scheduleChangeHooks';

export class SingingService {
  constructor(private repo = new SingingRepository(), private hooks: ScheduleChangeHooks = scheduleChangeHooks) {}

  async singers() {
    return (await this.repo.singers()).map(({ gender: _gender, ...singer }) => singer);
  }

  async saveSinger(s: Singer) {
    if (!Number.isSafeInteger(s.member_id) || ![s.lead, s.backup, s.organ].every(v => typeof v === 'boolean') ||
        !(s.lead || s.backup || s.organ) || ![null, 'Dimineata', 'Seara'].includes(s.service_restriction)) {
      throw new ValidationError('Alege cel puțin un rol și verifică disponibilitatea.');
    }
    if (!await this.repo.upsert(s)) throw new ValidationError('Membrul nu există.');
  }

  removeSinger(id: number) { return this.repo.remove(id); }
  listSchedules() { return this.repo.findAllSchedules(); }
  getSchedule(id: number) { return this.repo.findScheduleById(id); }

  async updateScheduleStatus(id: number, status: string): Promise<void> {
    if (!['draft', 'approved', 'published', 'archived'].includes(status)) throw new ValidationError('Stare nevalidă.');
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.statusChanging('singing', id, status);
      await this.repo.updateScheduleStatus(id, status);
      await reconcile();
    });
  }

  async deleteSchedule(id: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.deleting('singing', id);
      await this.repo.deleteSchedule(id);
      await reconcile();
    });
  }

}
