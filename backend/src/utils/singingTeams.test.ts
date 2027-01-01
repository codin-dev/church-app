import { expect, it, vi } from 'vitest';
import { applySelections, buildTeams, distribute, setOrganRoles, TeamPlan, validatePlan } from './singingTeams';
import type { Singer } from '../repositories/SingingRepository';
import type { MemberUnavailability } from '../repositories/ScheduleRepository';

const plan: TeamPlan = {
  start: '2027-01-01', end: '2027-01-31', days: [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }],
  lead: 2, backup: 2, organ: true, exceptions: [],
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

it('reserves the primary even with a vocal role and rotates substitutes only on absences', () => {
  const members = singers.map(s => ({ ...s, organ: [1, 4, 5].includes(s.member_id), service_restriction: null }));
  const { teams } = buildTeams({ ...plan, primaryOrganistId: 1, exceptions: [
    { id: 1, date: '2027-01-03', service: '' },
    { id: 1, date: '2027-01-10', service: 'Dimineata' },
    { id: 1, date: '2027-01-17', service: 'Seara' },
  ] }, members, []);
  distribute(teams);
  const organ = teams.map(t => t.seats[4].member);
  expect(organ.filter(id => id === 1)).toHaveLength(6);
  expect(organ.filter(id => id === 4)).toHaveLength(2);
  expect(organ.filter(id => id === 5)).toHaveLength(2);
  for (const { seats } of teams) {
    expect(seats.every(s => s.member)).toBe(true);
    expect(new Set(seats.map(s => s.member)).size).toBe(5);
    expect(seats.slice(0, 4).map(s => s.member)).not.toContain(1);
  }
});

it('respects recurring restrictions, leaves an uncovered organ seat empty and allows manual cover', () => {
  const members = singers.map(s => ({ ...s, organ: [1,2].includes(s.member_id), service_restriction: 'Dimineata' }));
  const { teams } = buildTeams({ ...plan, primaryOrganistId: 1, lead: 0, backup: 0 }, members, []);
  distribute(teams);
  expect(teams[0].seats[0].member).toBe(1);
  expect(teams[1].seats[0].member).toBeNull();
  const selections = teams.map(t => [t.seats[0].member]);
  selections[0] = [2];
  const fresh = buildTeams({ ...plan, primaryOrganistId: 1, lead: 0, backup: 0 }, members, []);
  applySelections(fresh.teams, selections);
  expect(fresh.teams[0].seats[0].member).toBe(2);
});

it('balances every vocal position independently for multi-role singers', () => {
  const members = singers.slice(0, 5).map(s => ({ ...s, lead: true, backup: true, service_restriction: null }));
  const { teams } = buildTeams({ ...plan, organ: false, backup: 1 }, members, []);
  distribute(teams);
  for (const singer of members) {
    const seats = teams.flatMap(t => t.seats).filter(s => s.member === singer.member_id);
    expect(seats.filter(s => s.role === 'lead')).toHaveLength(4);
    expect(seats.filter(s => s.role === 'backup')).toHaveLength(2);
  }
});

it('uses the actual musician’s vocal skills for each service, including instrument-only substitutes', () => {
  const members = singers.map(s => ({
    ...s, organ: s.member_id <= 3, lead: s.member_id === 1, backup: s.member_id === 3,
    service_restriction: s.member_id === 2 ? 'Dimineata' : s.member_id === 3 ? 'Seara' : null,
  }));
  const { teams, people } = buildTeams({ ...plan, lead: 0, backup: 0, primaryOrganistId: 1,
    exceptions: [{ id: 1, date: '2027-01-03', service: '' }] }, members, []);
  distribute(teams);
  setOrganRoles(teams, people);
  expect(teams.slice(0, 3).map(t => t.seats[0].role)).toEqual(['organ', 'organBackup', 'organLead']);
});

it('counts a dual-role primary once and rotates eligible singers even when parity is impossible', () => {
  const members = singers.slice(0, 4).map(s => ({ ...s, service_restriction: null }));
  const { teams } = buildTeams({ ...plan, primaryOrganistId: 1, lead: 1, backup: 0,
    end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Morning', 'Evening', 'Extra'] }] }, members, []);
  distribute(teams, new Map([[1, 'M'], [2, 'M'], [3, 'F'], [4, 'F']]));
  expect(teams.map(t => t.seats[1].member)).toEqual([1, 1, 1]);
  const voices = teams.map(t => t.seats[0].member);
  expect(new Set(voices.slice(0, 2))).toEqual(new Set([3, 4]));
  expect(voices[2]).toBe(2);
});

it('exchanges matching roles across services after a later role skews both teams', () => {
  const tie = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const teams = [[3, 4], [5, 6]].map((candidates, i) => ({
      date: '2027-01-03', service: String(i), seats: [
        { role: 'lead' as const, candidates: [1, 2], member: null },
        { role: 'backup' as const, candidates, member: null },
      ],
    }));
    distribute(teams, new Map([[1, 'M'], [2, 'F'], [3, 'M'], [4, 'M'], [5, 'F'], [6, 'F']]));
    expect(teams.map(t => t.seats.map(s => s.member))).toEqual([[2, 3], [1, 5]]);
  } finally { tie.mockRestore(); }
});

it('can correct a single service using an equally scheduled alternative without duplicating a singer', () => {
  const tie = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const team = { date: '2027-01-03', service: 'Morning', seats: [
      { role: 'lead' as const, candidates: [1, 2], member: null },
      { role: 'backup' as const, candidates: [1, 3], member: null },
    ] };
    distribute([team], new Map([[1, 'M'], [2, 'F'], [3, 'M']]));
    expect(team.seats.map(s => s.member)).toEqual([2, 3]);
  } finally { tie.mockRestore(); }
});

it('can improve a three-person service while keeping the other service within one of parity', () => {
  const tie = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const teams = [[3, 4], [5, 6]].map((candidates, i) => ({
      date: '2027-01-03', service: String(i), seats: [
        { role: 'lead' as const, candidates: [1, 2], member: null },
        { role: 'backup' as const, candidates, member: null },
        { role: 'backup' as const, candidates, member: null },
      ],
    }));
    distribute(teams, new Map([[1, 'M'], [2, 'F'], [3, 'M'], [4, 'M'], [5, 'F'], [6, 'M']]));
    expect(teams.map(t => t.seats[0].member)).toEqual([2, 1]);
  } finally { tie.mockRestore(); }
});
