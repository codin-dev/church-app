import { joinTransaction } from '../access/transaction';
import { SingingRepository } from '../repositories/SingingRepository';
import { SingingTeamRepository } from '../repositories/SingingTeamRepository';
import { ScheduleRepository } from '../repositories/ScheduleRepository';
import { ValidationError } from '../utils/errors';
import { applySelections, buildTeams, distribute, TeamPlan, validatePlan } from '../utils/singingTeams';

export class SingingTeamService {
  constructor(
    private roster = new SingingRepository(),
    private schedules = new ScheduleRepository(),
    private teams = new SingingTeamRepository(),
  ) {}

  private async prepare(plan: TeamPlan, restoring = false) {
    validatePlan(plan);
    const roster = await this.roster.singers();
    const ids = [...new Set(roster.map(m => m.member_id))];
    const absent = await this.schedules.getUnavailabilities(ids, plan.start, plan.end);
    return buildTeams(plan, roster, absent, restoring);
  }

  async restore(schedule: NonNullable<Awaited<ReturnType<SingingRepository['findScheduleById']>>>) {
    const plan = schedule.config.teamPlan;
    if (!plan) throw new ValidationError('Lipsește configurația programării.');
    const { teams, people } = await this.prepare(plan, true);
    const names = new Map(people.map(person => [person.id, person.name]));
    for (const team of teams) {
      const slot = schedule.slots.find(s => s.slot_date === team.date && s.service_label === team.service);
      const assigned = schedule.assignments.filter(e => e.slot_id === slot?.id);
      for (const [position, seat] of team.seats.entries()) {
        const index = assigned.findIndex(e => e.team_role === seat.role && (e.position === null || e.position === position));
        if (index < 0) continue;
        const [entry] = assigned.splice(index, 1);
        seat.member = entry.member_id;
        names.set(entry.member_id, entry.member_name);
      }
    }
    return { teams, people: Array.from(names, ([id, name]) => ({ id, name })) };
  }

  async preview(plan: TeamPlan) {
    const result = await this.prepare(plan);
    distribute(result.teams);
    return result;
  }

  async save(data: { title: string; plan: TeamPlan; selections: (number | null)[][]; version: string },
    userId: number, id?: number) {
    return joinTransaction(async () => {
      const plan: TeamPlan = id === undefined ? data.plan : await this.teams.lockDraft(id, data.version);
      const { teams } = await this.prepare(plan);
      applySelections(teams, data.selections);
      if (id === undefined) {
        if (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 255) {
          throw new ValidationError('Introdu un titlu de cel mult 255 de caractere.');
        }
        const schedule = await this.roster.createSchedule(data.title.trim(), plan, userId);
        id = schedule.id;
      } else {
        await this.roster.deleteSlotsBySchedule(id);
      }
      await this.teams.insertTeams(id, teams);
      return { id };
    });
  }
}
