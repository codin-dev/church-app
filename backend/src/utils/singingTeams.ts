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
  primaryOrganistId?: number;
  singerIds?: number[];
  exceptions: { id: number; date: string; service: string }[];
}

export type Role = 'lead' | 'backup' | 'organ' | 'organLead' | 'organBackup';
export interface Team {
  date: string;
  service: string;
  unavailable?: number[];
  seats: { role: Role; primary?: number; reason?: string; candidates: number[]; member: number | null }[];
}

const iso = (value: string | Date) => typeof value === 'string' ? value.slice(0, 10) : formatDateISO(value);
const validDate = (s: string) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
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
  if (p.singerIds !== undefined && (!Array.isArray(p.singerIds) || !p.singerIds.length ||
    p.singerIds.some(id => !Number.isSafeInteger(id) || id < 1))) {
    throw new ValidationError('Selectează cel puțin un cântăreț pentru această programare.');
  }
  if (!Array.isArray(p.exceptions) || p.exceptions.some(x => !x || !Number.isSafeInteger(x.id) ||
      !validDate(x.date) || typeof x.service !== 'string')) throw new ValidationError('Verifică absențele.');
  if ((p.primaryOrganistId !== undefined && (!Number.isSafeInteger(p.primaryOrganistId) || p.primaryOrganistId < 1)) ||
      typeof p.organ !== 'boolean' ||
      ![p.lead, p.backup].every(n => Number.isInteger(n) && n >= 0 && n <= 20) ||
      !(p.lead || p.backup || p.organ)) {
    throw new ValidationError('Alege cântăreții și cel puțin un loc în echipă (maximum 20 pe tip de voce).');
  }
}

export function buildTeams(p: TeamPlan, members: Singer[], absent: MemberUnavailability[], restoring = false) {
  const people = members.map(m => ({
    id: m.member_id, name: m.member_name, lead: m.lead, backup: m.backup, organ: m.organ,
  }));
  if (!restoring && !people.length) throw new ValidationError('Adaugă cântăreți în listă.');
  const blocked = new Set(absent.map(a => [iso(a.unavailable_date), normalized(a.service_label || ''), a.member_id].join('|')));
  for (const x of p.exceptions) blocked.add([x.date, normalized(x.service), x.id].join('|'));
  const roles: ('lead' | 'backup' | 'organ')[] = [...Array(p.lead).fill('lead'), ...Array(p.backup).fill('backup')];
  if (p.organ) roles.push('organ');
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
        const qualified = members.filter(m => m[role]);
        const candidates = qualified.filter(m => available.has(m)).map(m => m.member_id);
        let reason: string | undefined;
        if (!candidates.length) {
          if (!qualified.length) {
            reason = p.singerIds ? 'Nicio persoană selectată nu are acest rol.' : 'Adaugă acest rol în lista cântăreților.';
          } else if (qualified.length === 1) {
            reason = qualified[0].member_name + ' nu poate participa la acest serviciu.';
          } else {
            reason = 'Niciuna dintre cele ' + qualified.length + ' persoane cu acest rol nu este disponibilă.';
          }
        }
        const primary = role === 'organ' ? p.primaryOrganistId : undefined;
        return { role, primary, candidates, member: null, reason };
      });
      const unavailable = members.filter(m => blocked.has(date + '||' + m.member_id) ||
        blocked.has([date, key, m.member_id].join('|'))).map(m => m.member_id);
      teams.push({ date, service, seats, unavailable });
    }
  }
  if (!teams.length) throw new ValidationError('Perioada nu conține zilele alese.');
  return { teams, people };
}

// Resolve the additional voice after matching so a musician without a vocal
// role can cover the same instrument. The saved assignment retains both roles.
export function setOrganRoles(teams: Team[], people: { id: number; lead: boolean; backup: boolean }[]) {
  const singers = new Map(people.map(person => [person.id, person]));
  for (const { seats } of teams) {
    for (const seat of seats) {
      if (seat.role !== 'organ' || seat.member === null) continue;
      const singer = singers.get(seat.member);
      seat.role = singer?.lead ? 'organLead' : singer?.backup ? 'organBackup' : 'organ';
    }
  }
}

// Match scarce roles first. An augmenting path can move a multi-role singer
// to another seat when the only alternative would be an incomplete team.
export function distribute(teams: Team[], genders: ReadonlyMap<number, 'M' | 'F'> = new Map()) {
  const weight = (id: number) => genders.get(id) === 'M' ? 1 : genders.get(id) === 'F' ? -1 : 0;
  const totals = new Map<number, number>();
  const byRole = new Map<Role, Map<number, number>>();
  const last = new Map<number, string>();
  const byService = new Map<string, Map<number, number>>();
  for (const { seats, date, service } of teams) {
    const serviceCounts = byService.get(service) ?? new Map<number, number>();
    byService.set(service, serviceCounts);
    const taken = new Map<number, Team['seats'][number]>();
    // Reserve the primary before matching voices. Keep all candidates available
    // in the preview so a leader can still make an explicit substitution.
    const reserved = seats.find(s => s.primary && s.candidates.includes(s.primary));
    if (reserved?.primary) {
      reserved.member = reserved.primary;
      taken.set(reserved.primary, reserved);
    }
    function assign(seat: Team['seats'][number], seen: Set<number>): boolean {
      const load = (id: number) => byRole.get(seat.role)?.get(id) ?? 0;
      // Count each participant once, including a reserved accompanist.
      const balance = [...taken.keys()].reduce((sum, id) => sum + weight(id), 0);
      const choices = seat.candidates.map(id => ({
        id, gap: Math.abs(balance + weight(id)), tie: Math.random(),
      })).sort((a, b) =>
        Number(taken.has(a.id)) - Number(taken.has(b.id)) ||
        load(a.id) - load(b.id) ||
        (totals.get(a.id) ?? 0) - (totals.get(b.id) ?? 0) ||
        a.gap - b.gap ||
        Number(last.get(a.id) === date) - Number(last.get(b.id) === date) ||
        (serviceCounts.get(a.id) ?? 0) - (serviceCounts.get(b.id) ?? 0) || a.tie - b.tie);
      for (const { id } of choices) {
        if (seen.has(id)) continue;
        seen.add(id);
        const previous = taken.get(id);
        if (reserved && previous === reserved) continue;
        if (!previous || assign(previous, seen)) {
          seat.member = id;
          taken.set(id, seat);
          return true;
        }
      }
      return false;
    }
    const isOrgan = (s: Team['seats'][number]) => s.role === 'organ';
    for (const seat of [...seats].sort((a, b) =>
      Number(isOrgan(b)) - Number(isOrgan(a)) || a.candidates.length - b.candidates.length)) {
      if (seat !== reserved) assign(seat, new Set());
    }
    for (const [id, seat] of taken) {
      totals.set(id, (totals.get(id) ?? 0) + 1);
      const counts = byRole.get(seat.role) ?? new Map<number, number>();
      counts.set(id, (counts.get(id) ?? 0) + 1);
      byRole.set(seat.role, counts);
      last.set(id, date);
      serviceCounts.set(id, (serviceCounts.get(id) ?? 0) + 1);
    }
  }
  // Limited availability can force an imbalance late in the period. Search
  // for a chain of replacements, each eligible and unused in its service.
  // Only the two endpoints change loads, so each pass reduces squared loads.
  let changed: boolean;
  do {
    changed = false;
    for (const [role, counts] of byRole) {
      if (transfer(teams, role, counts, totals)) changed = true;
    }
  } while (changed);
  if (genders.size) balanceTeams(teams, weight, byRole, totals);
}

// A later role or a transfer may undo the initial preference. First exchange
// seats of the same role across services, preserving every person's counts.
// Index reciprocal offers instead of comparing every pair of services.
function balanceTeams(teams: Team[], weight: (id: number) => number,
  byRole: Map<Role, Map<number, number>>, totals: Map<number, number>) {
  type Seat = Team['seats'][number];
  const rows = teams.map(({ seats }) => {
    const used = new Set(seats.flatMap(s => s.member === null ? [] : [s.member]));
    return { seats, used, gap: [...used].reduce((sum, id) => sum + weight(id), 0) };
  });
  if (!rows.some(row => Math.abs(row.gap) > 1)) return;
  type Row = typeof rows[number];
  const offers = new Map<string, { row: Row; seat: Seat }>();
  function replace(row: Row, seat: Seat, id: number) {
    row.used.delete(seat.member!);
    row.used.add(id);
    row.gap += weight(id) - weight(seat.member!);
    seat.member = id;
  }
  for (const row of rows) {
    for (const seat of row.seats) {
      const from = seat.member;
      if (from === null || from === seat.primary || row.gap * weight(from) <= 0) continue;
      for (const to of seat.candidates) {
        if (row.used.has(to) || weight(to) !== -weight(from)) continue;
        const other = offers.get([seat.role, to, from].join(':'));
        // An earlier exchange may have invalidated this offer.
        // An odd team may change its majority while staying equally close to parity.
        if (other && other.seat.member === to && !other.row.used.has(from)
          && other.row.gap * weight(to) > 0 && Math.abs(row.gap - other.row.gap) > 2) {
          replace(other.row, other.seat, from);
          replace(row, seat, to);
          break;
        }
        offers.set([seat.role, from, to].join(':'), { row, seat });
      }
    }
  }

  // A single replacement can also reverse a one-seat difference without
  // changing either the overall or the per-role distribution of counts.
  for (const row of rows) {
    for (const seat of row.seats) {
      const from = seat.member;
      if (from === null || from === seat.primary || row.gap * weight(from) < 2) continue;
      const counts = byRole.get(seat.role)!;
      const to = seat.candidates.find(id => !row.used.has(id) && weight(id) === -weight(from)
        && counts.get(from) === (counts.get(id) ?? 0) + 1
        && totals.get(from) === (totals.get(id) ?? 0) + 1);
      if (to === undefined) continue;
      replace(row, seat, to);
      for (const loads of [counts, totals]) {
        loads.set(from, loads.get(from)! - 1);
        loads.set(to, (loads.get(to) ?? 0) + 1);
      }
    }
  }
}

function transfer(teams: Team[], role: Role, counts: Map<number, number>, totals: Map<number, number>) {
  type Seat = Team['seats'][number];
  const options = new Map<number, Map<number, Seat>>();
  for (const { seats } of teams) {
    const used = new Set(seats.map(s => s.member));
    for (const seat of seats) {
      if (seat.role !== role || seat.member === null || seat.member === seat.primary) continue;
      const alternatives = options.get(seat.member) ?? new Map<number, Seat>();
      options.set(seat.member, alternatives);
      for (const id of seat.candidates) if (!used.has(id)) alternatives.set(id, seat);
    }
  }
  for (const [source, total] of counts) {
    const sourceTotal = totals.get(source) ?? 0;
    if (sourceTotal < 2) continue;
    const queue = [source];
    const previous = new Map<number, Seat>();
    for (const from of queue) {
      for (const [id, seat] of options.get(from) ?? []) {
        if (id === source || previous.has(id)) continue;
        previous.set(id, seat);
        const load = counts.get(id) ?? 0;
        const targetTotal = totals.get(id) ?? 0;
        // A one-seat difference can be reversed without worsening role balance.
        if (load + 1 < total || (load + 1 === total && targetTotal + 1 < sourceTotal)) {
          totals.set(source, sourceTotal - 1);
          totals.set(id, targetTotal + 1);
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
