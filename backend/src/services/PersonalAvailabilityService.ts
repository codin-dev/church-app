import { PersonalAvailabilityRepository, coordinatorPermission, ScheduleKind } from '../repositories/PersonalAvailabilityRepository';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';
import { isModuleOn } from '../modules/moduleState';
import { localNow } from './agendaDates';
import { scheduleWrite } from './scheduleChangeHooks';
import { formatted, readRules } from './notifications/rules';
import { dispatch } from './notifications/dispatch';

const validDate = (value: unknown): value is string => typeof value === 'string' &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10) === value;

export class PersonalAvailabilityService {
  constructor(private repo = new PersonalAvailabilityRepository(), private moduleOn = isModuleOn, private send = dispatch) {}

  private async kinds(): Promise<ScheduleKind[]> {
    const [singing, preaching] = await Promise.all([this.moduleOn('songs'), this.moduleOn('schedules')]);
    return [...(singing ? ['singing' as const] : []), ...(preaching ? ['preaching' as const] : [])];
  }

  async list(userId: number) {
    const [member, kinds] = await Promise.all([this.repo.member(userId), this.kinds()]);
    return { enabled: !!member && kinds.length > 0, kinds,
      absences: member && kinds.length ? await this.repo.list(member.id, localNow().date) : [] };
  }

  async add(userId: number, start: unknown, end: unknown) {
    const today = localNow().date;
    if (!validDate(start) || !validDate(end) || start < today || start > end ||
      Date.parse(end) - Date.parse(start) > 365 * 86400000) {
      throw new ValidationError('Alege o perioadă validă, începând de azi, de cel mult 366 de zile.');
    }
    return scheduleWrite(async () => {
      const member = await this.repo.member(userId);
      const kinds = await this.kinds();
      if (!member || !kinds.length) throw new ForbiddenError('Indisponibilitățile nu sunt disponibile pentru acest cont.');
      const conflicts = await this.repo.conflicts(member.id,start,end,kinds);
      await this.repo.add(member.id,userId,start,end);
      const withoutCoordinator: ScheduleKind[] = [];
      if (conflicts.length) {
        const { rules } = await readRules();
        for (const kind of kinds) {
          const affected = conflicts.filter(c => c.kind === kind);
          if (!affected.length) continue;
          const coordinatorId = await this.repo.coordinatorId(kind);
          const coordinator = (await this.repo.candidates(kind)).find(c => c.id === coordinatorId);
          if (!coordinator) { withoutCoordinator.push(kind); continue; }
          const root = kind === 'singing' ? '/dashboard/cantari/programari' : '/dashboard/schedules';
          for (const id of new Set(affected.map(c => c.scheduleId))) {
            const dates = [...new Set(affected.filter(c => c.scheduleId === id).map(c => c.date))];
            const label = kind === 'singing' ? 'cântări' : 'predică și îndemn';
            const firstDates = dates.slice(0, 3).map(date => date.split('-').reverse().join('.')).join(', ');
            const more = dates.length > 3 ? ' (+' + (dates.length - 3) + ')' : '';
            const summary = member.name + ' nu poate participa la ' + label + ' pe ' + firstDates + more + '.';
            await this.send(formatted(rules,'availabilityConflict',{ summary }), [coordinator], {
              permission: coordinatorPermission(kind), memberId: coordinator.memberId, path: root + '/' + id,
              footer: rules.find(r => r.id === 'footer')!.message,
            });
          }
        }
      }
      return { hasConflicts: conflicts.length > 0, withoutCoordinator, absences: await this.repo.list(member.id,today) };
    });
  }

  async remove(userId: number, id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new NotFoundError();
    return scheduleWrite(async () => {
      const member = await this.repo.member(userId);
      if (!member || !(await this.kinds()).length) throw new ForbiddenError();
      if (!await this.repo.remove(member.id,id)) throw new NotFoundError();
    });
  }

  async coordinator(kind: ScheduleKind) {
    const id = await this.repo.coordinatorId(kind);
    const candidates = (await this.repo.candidates(kind)).map(({id,name}) => ({id,name}));
    return { id: candidates.some(c => c.id === id) ? id : null, candidates };
  }

  async setCoordinator(kind: ScheduleKind, id: unknown) {
    if (id !== null && (typeof id !== 'number' || !(await this.repo.candidates(kind)).some(c => c.id === id))) {
      throw new ValidationError('Alege un membru cu un cont activ și permisiunea de a gestiona programările.');
    }
    await this.repo.setCoordinator(kind,id as number | null);
    return this.coordinator(kind);
  }
}
