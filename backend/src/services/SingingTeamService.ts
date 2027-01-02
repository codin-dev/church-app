import { joinTransaction } from '../access/transaction';
import { SingingRepository } from '../repositories/SingingRepository';
import { SingingTeamRepository } from '../repositories/SingingTeamRepository';
import { ScheduleRepository } from '../repositories/ScheduleRepository';
import { ValidationError } from '../utils/errors';
import { applySelections, buildTeams, distribute, setOrganRoles, TeamPlan, validatePlan } from '../utils/singingTeams';

export class SingingTeamService {
  constructor(
    private roster = new SingingRepository(),
    private schedules = new ScheduleRepository(),
    private teams = new SingingTeamRepository(),
  ) {}

  private async prepare(plan: TeamPlan, mode: 'restore' | 'preview' | 'save') {
    validatePlan(plan);
    const singers = await this.roster.singers();
    const selectedIds = plan.singerIds && new Set(plan.singerIds);
    const roster = selectedIds ? singers.filter(singer => selectedIds.has(singer.member_id)) : singers;
    if (selectedIds && !roster.length && mode !== 'restore') {
      throw new ValidationError('Nicio persoană selectată nu mai este în lista cântăreților.');
    }
    const ids = [...new Set(roster.map(m => m.member_id))];
    const absent = await this.schedules.getUnavailabilities(ids, plan.start, plan.end);
    const result = buildTeams(plan, roster, absent, mode === 'restore');
    if (mode === 'preview') {
      distribute(result.teams, new Map(roster.map(m => [m.member_id, m.gender])));
      setOrganRoles(result.teams, result.people);
    }
    return result;
  }

  async restore(schedule: NonNullable<Awaited<ReturnType<SingingRepository['findScheduleById']>>>) {
    const plan = schedule.config.teamPlan;
    if (!plan) throw new ValidationError('Lipsește configurația programării.');
    const { teams, people } = await this.prepare(plan, 'restore');
    const roster = new Map(people.map(person => [person.id, person]));
    for (const team of teams) {
      const slot = schedule.slots.find(s => s.slot_date === team.date && s.service_label === team.service);
      const assigned = schedule.assignments.filter(e => e.slot_id === slot?.id);
      for (const [position, seat] of team.seats.entries()) {
        const index = assigned.findIndex(e => (e.team_role === seat.role ||
          (seat.role === 'organ' && (e.team_role === 'organLead' || e.team_role === 'organBackup'))) &&
          (e.position === null || e.position === position));
        if (index < 0) continue;
        const [entry] = assigned.splice(index, 1);
        seat.member = entry.member_id;
        seat.role = entry.team_role;
        if (!roster.has(entry.member_id)) {
          roster.set(entry.member_id, { id: entry.member_id, name: entry.member_name, lead: false, backup: false, organ: false });
        }
      }
    }
    return { teams, people: Array.from(roster.values()) };
  }

  async preview(plan: TeamPlan) {
    return this.prepare(plan, 'preview');
  }

  async save(data: { regenerate?: boolean; title: string; plan: TeamPlan; selections: (number | null)[][]; version: string },
    userId: number, id?: number) {
    return joinTransaction(async () => {
      const saved = id === undefined ? undefined : await this.teams.lockDraft(id, data.version);
      const replacePlan = id === undefined || data.regenerate === true;
      const plan: TeamPlan = replacePlan ? data.plan : saved;
      if (replacePlan && (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 255)) {
        throw new ValidationError('Introdu un titlu de cel mult 255 de caractere.');
      }
      const { teams, people } = await this.prepare(plan, 'save');
      applySelections(teams, data.selections);
      setOrganRoles(teams, people);
      if (id === undefined) {
        const schedule = await this.roster.createSchedule(data.title.trim(), plan, userId);
        id = schedule.id;
      } else {
        if (replacePlan) await this.teams.updatePlan(id, data.title.trim(), plan);
        await this.roster.deleteSlotsBySchedule(id);
      }
      await this.teams.insertTeams(id, teams);
      return { id };
    });
  }
}
