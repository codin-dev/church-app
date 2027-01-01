import { expect, it, vi } from 'vitest';
import { applySelections, buildTeams, distribute, TeamPlan, validatePlan } from './singingTeams';
import type { Singer } from '../repositories/SingingRepository';
import type { MemberUnavailability } from '../repositories/ScheduleRepository';

const plan: TeamPlan = {
  start: '2027-01-01', end: '2027-01-31', days: [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }],
  lead: 2, backup: 2, organ: true, organLead: true, exceptions: [], organists: [1],
};
const singers = Array.from({ length: 10 }, (_, i) => ({
  member_id: i + 1, lead: i < 5, backup: i >= 5, organ: i === 0, member_name: 'Singer ' + i,
  service_restriction: i === 1 ? 'Seara' : i === 2 ? 'Dimineata' : null,
})) as Singer[];

it('rotates a single roster with a dual-role organist and balances the period', () => {
  const { teams } = buildTeams(plan, singers, []);
  distribute(teams);
  expect(teams).toHaveLength(10);
  for (const { seats, service } of teams) {
    expect(seats[4].member).toBe(1);
    expect(new Set(seats.map(s => s.member)).size).toBe(5);
    expect(seats.map(s => s.member)).not.toContain(service === 'Seara' ? 3 : 2);
  }
  const ids = teams.flatMap(t => t.seats.map(s => s.member));
  for (let id = 6; id <= 10; id++) expect(ids.filter(i => i === id)).toHaveLength(4);
  expect(new Set(ids).size).toBe(10);
});

it('rejects invalid manual choices and preserves vacancies for day and service absences', () => {
  const absent = [{ member_id: 1, unavailable_date: '2027-01-03', service_label: null },
    { member_id: 4, unavailable_date: '2027-01-03', service_label: 'Dimineața' }] as MemberUnavailability[];
  const { teams } = buildTeams(plan, singers, absent);
  distribute(teams);
  expect(teams[0].seats[0].candidates).not.toContain(4);
  expect(teams[1].seats[0].candidates).toContain(4);
  expect(teams.slice(0, 2).map(t => t.seats[4].member)).toEqual([null, null]);
  const rows = teams.map(t => t.seats.map(s => s.member));
  rows[0][0] = rows[0][1];
  expect(() => applySelections(teams, rows)).toThrow();
  rows[0][0] = 4;
  expect(() => applySelections(teams, rows)).toThrow();
});

it('rejects duplicate services, empty teams and invalid periods', () => {
  expect(() => validatePlan(plan)).not.toThrow();
  expect(() => validatePlan({ ...plan, days: [{ dayOfWeek: 0, services: ['Dimineața', 'Dimineata'] }] })).toThrow();
  expect(() => validatePlan({ ...plan, lead: 0, backup: 0, organ: false })).toThrow();
  expect(() => validatePlan({ ...plan, end: '2026-02-29' })).toThrow();
});

it('balances through a chain when no single direct replacement improves the counts', () => {
  const tie = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const teams = [[1, 2], [2, 3], [1]].map((candidates, i) => ({
      date: '2027-01-0' + (i + 1), service: 'Seara', seats: [{ role: 'lead' as const, candidates, member: null }],
    }));
    distribute(teams);
    expect(teams.map(t => t.seats[0].member)).toEqual([2, 3, 1]);
  } finally { tie.mockRestore(); }
});
