import type { Singer } from '../repositories/SingingRepository';
import type { MemberUnavailability } from '../repositories/ScheduleRepository';
import { ValidationError } from './errors';
import { formatDateISO } from './dateUtils';

export interface TeamPlan {
  start: string;
  end: string;
  days: { dayOfWeek: number; services: string[] }[];
  lead: number;
  backup: number;
  organ: boolean;
  organLead: boolean;
  organists: number[];
  exceptions: { id: number; date: string; service: string }[];
}

export type Role = 'lead' | 'backup' | 'organ' | 'organLead';
export interface Team {
  date: string;
  service: string;
  seats: { role: Role; reason?: string; candidates: number[]; member: number | null }[];
}

const iso = (value: string | Date) => typeof value === 'string' ? value.slice(0, 10) : formatDateISO(value);
const validDate = (s: string) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const ids = (v: number[]) => Array.isArray(v) && v.every(i => Number.isSafeInteger(i) && i > 0);
const normalized = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

export function validatePlan(p: TeamPlan) {
  if (!p || !validDate(p.start) || !validDate(p.end) || p.start > p.end ||
      Date.parse(p.end) - Date.parse(p.start) > 365 * 86400000) {
    throw new ValidationError('Alege o perioadă validă de cel mult 366 de zile.');
  }
  if (!Array.isArray(p.days) || !p.days.length || new Set(p.days.map(d => d?.dayOfWeek)).size !== p.days.length ||
    p.days.some(d => !d || !Number.isInteger(d.dayOfWeek) || d.dayOfWeek < 0 || d.dayOfWeek > 6 ||
      !Array.isArray(d.services) || !d.services.length || d.services.length > 6 ||
      d.services.some(s => typeof s !== 'string' || !s.trim() || s.length > 100) ||
      new Set(d.services.map(normalized)).size !== d.services.length)) {
    throw new ValidationError('Alege zilele și dă fiecărui serviciu un nume distinct.');
  }
  if (!Array.isArray(p.exceptions) || p.exceptions.some(x => !x || !Number.isSafeInteger(x.id) ||
      !validDate(x.date) || typeof x.service !== 'string')) throw new ValidationError('Verifică absențele.');
  if (!ids(p.organists) ||
      typeof p.organ !== 'boolean' || typeof p.organLead !== 'boolean' ||
      ![p.lead, p.backup].every(n => Number.isInteger(n) && n >= 0 && n <= 20) ||
      !(p.lead || p.backup || p.organ)) {
    throw new ValidationError('Alege cântăreții și cel puțin un loc în echipă (maximum 20 pe tip de voce).');
  }
}

export function buildTeams(p: TeamPlan, members: Singer[], absent: MemberUnavailability[], restoring = false) {
  const names = new Map(members.map(m => [m.member_id, m.member_name]));
  if (!restoring && !names.size) throw new ValidationError('Adaugă cântăreți în listă.');
  const blocked = new Set(absent.map(a => [iso(a.unavailable_date), normalized(a.service_label || ''), a.member_id].join('|')));
  for (const x of p.exceptions) blocked.add([x.date, normalized(x.service), x.id].join('|'));
  const roles: Role[] = [...Array(p.lead).fill('lead'), ...Array(p.backup).fill('backup')];
  if (p.organ) roles.push(p.organLead ? 'organLead' : 'organ');
  const teams: Team[] = [];
  for (let time = Date.parse(p.start); time <= Date.parse(p.end); time += 86400000) {
    const day = new Date(time);
    const date = day.toISOString().slice(0, 10);
    for (const service of p.days.find(d => d.dayOfWeek === day.getUTCDay())?.services ?? []) {
      const key = normalized(service);
      const available = new Set(members.filter(m =>
        (!m.service_restriction || (m.service_restriction !== 'none' && normalized(m.service_restriction) === key)) &&
        !blocked.has(date + '||' + m.member_id) && !blocked.has([date, key, m.member_id].join('|'))));
      const seats = roles.map(role => {
        const qualified = members.filter(m => role === 'organ' || role === 'organLead'
          ? m.organ && p.organists.includes(m.member_id) && (role === 'organ' || m.lead)
          : m[role]);
        const candidates = qualified.filter(m => available.has(m)).map(m => m.member_id);
        let reason: string | undefined;
        if (!candidates.length) {
          if (!qualified.length) {
            reason = role === 'organLead' ? 'Alege un organist care are și rolul de voce principală.'
              : 'Adaugă acest rol în lista cântăreților.';
          } else if (qualified.length === 1) {
            reason = qualified[0].member_name + ' nu poate participa la acest serviciu.';
          } else {
            reason = 'Niciuna dintre cele ' + qualified.length + ' persoane cu acest rol nu este disponibilă.';
          }
        }
        return { role, candidates, member: null, reason };
      });
      teams.push({ date, service, seats });
    }
  }
  if (!teams.length) throw new ValidationError('Perioada nu conține zilele alese.');
  return { teams, people: Array.from(names, ([id, name]) => ({ id, name })) };
}

// Match scarce roles first. An augmenting path can move a multi-role singer
// to another seat when the only alternative would be an incomplete team.
export function distribute(teams: Team[]) {
  const counts = new Map<number, number>();
  const load = (id: number) => counts.get(id) ?? 0;
  const last = new Map<number, string>();
  for (const { seats, date } of teams) {
    const taken = new Map<number, Team['seats'][number]>();
    function assign(seat: Team['seats'][number], seen: Set<number>): boolean {
      const choices = seat.candidates.map(id => ({ id, tie: Math.random() })).sort((a, b) =>
        Number(taken.has(a.id)) - Number(taken.has(b.id)) ||
        load(a.id) - load(b.id) ||
        Number(last.get(a.id) === date) - Number(last.get(b.id) === date) || a.tie - b.tie);
      for (const { id } of choices) {
        if (seen.has(id)) continue;
        seen.add(id);
        const previous = taken.get(id);
        if (!previous || assign(previous, seen)) {
          seat.member = id;
          taken.set(id, seat);
          return true;
        }
      }
      return false;
    }
    for (const seat of [...seats].sort((a, b) => a.candidates.length - b.candidates.length)) {
      assign(seat, new Set());
    }
    for (const id of taken.keys()) {
      counts.set(id, load(id) + 1);
      last.set(id, date);
    }
  }
  // Limited availability can force an imbalance late in the period. Search
  // for a chain of replacements, each eligible and unused in its service.
  // Only the two endpoints change loads, so each pass reduces squared loads.
  while (transfer(teams, counts)) { /* repeat until no improving path remains */ }
}

function transfer(teams: Team[], counts: Map<number, number>) {
  type Seat = Team['seats'][number];
  const options = new Map<number, Map<number, Seat>>();
  for (const { seats } of teams) {
    const used = new Set(seats.map(s => s.member));
    for (const seat of seats) {
      if (seat.member === null) continue;
      const alternatives = options.get(seat.member) ?? new Map<number, Seat>();
      options.set(seat.member, alternatives);
      for (const id of seat.candidates) if (!used.has(id)) alternatives.set(id, seat);
    }
  }
  for (const [source, total] of counts) {
    if (total < 2) continue;
    const queue = [source];
    const previous = new Map<number, Seat>();
    for (const from of queue) {
      for (const [id, seat] of options.get(from) ?? []) {
        if (id === source || previous.has(id)) continue;
        previous.set(id, seat);
        const load = counts.get(id) ?? 0;
        if (load + 1 < total) {
          counts.set(source, total - 1);
          counts.set(id, load + 1);
          let target = id;
          while (target !== source) {
            const change = previous.get(target)!;
            const original = change.member!;
            change.member = target;
            target = original;
          }
          return true;
        }
        queue.push(id);
      }
    }
  }
  return false;
}

export function applySelections(teams: Team[], selections: (number | null)[][]) {
  const invalid = () => new ValidationError('Verifică echipele. Lista sau disponibilitatea s-a schimbat. Generează din nou.');
  if (!Array.isArray(selections) || selections.length !== teams.length) throw invalid();
  teams.forEach(({ seats }, i) => {
    const row = selections[i];
    if (!Array.isArray(row) || row.length !== seats.length) throw invalid();
    const used = new Set<number>();
    seats.forEach((seat, j) => {
      const id = row[j];
      if (id === null) return;
      if (!seat.candidates.includes(id) || used.has(id)) throw invalid();
      seat.member = id;
      used.add(id);
    });
  });
}
