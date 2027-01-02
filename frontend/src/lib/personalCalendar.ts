import type { MyScheduleEntry } from './mySchedules';
import type { Absence } from './api/availability';

export type Period = Pick<Absence, 'start' | 'end'>;
export type Selection = Period & { complete: boolean };

export function selectDay(previous: Selection | null, date: string, today: string): Selection {
  if (!previous || previous.complete || previous.start < today || date < today) {
    return { start: date, end: date, complete: false };
  }
  return date < previous.start
    ? { start: date, end: previous.start, complete: true }
    : { start: previous.start, end: date, complete: true };
}

export const includesDay = ({ start, end }: Period, day: string) => start <= day && day <= end;
export const duration = ({ start, end }: Period) => 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
export const unavailable = (absences: Period[], day: string) => absences.some(item => includesDay(item, day));

const iso = (date: Date) => date.toISOString().slice(0, 10);

export function shiftMonth(month: string, amount: number) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + amount);
  return iso(date).slice(0, 7);
}

export function monthCells(month: string) {
  const first = new Date(month + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return Array.from({ length: offset + count }, (_, i) =>
    i < offset ? null : month + '-' + String(i - offset + 1).padStart(2, '0'));
}

export function marker(entry: MyScheduleEntry) {
  if (entry.kind === 'singing') return 'singing';
  const role = entry.role.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (role.includes('indemn')) return 'exhortation';
  return role.includes('predic') ? 'sermon' : 'other';
}

export function groupDates(entries: MyScheduleEntry[]) {
  const grouped = new Map<string, MyScheduleEntry[]>();
  for (const entry of entries) {
    if (!grouped.has(entry.date)) grouped.set(entry.date, []);
    grouped.get(entry.date)!.push(entry);
  }
  return grouped;
}

const dayLabel = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const dateLabel = (day: string) => dayLabel.format(new Date(day));
export function periodLabel({ start, end }: Period) {
  if (start === end) return dateLabel(start);
  if (start.slice(0, 7) === end.slice(0, 7)) return Number(start.slice(-2)) + '–' + dateLabel(end);
  return dayLabel.formatRange(new Date(start), new Date(end));
}

export function previewPeriod(period: Period, entries: MyScheduleEntry[], absences: Absence[]) {
  const selected = entries.filter(entry => includesDay(period, entry.date));
  return {
    selected,
    newConflict: selected.some(entry => !unavailable(absences, entry.date)),
    covered: absences.find(item => item.start <= period.start && item.end >= period.end),
  };
}
