/** Mirrors backend/src/services/mySchedules.ts. Keep the names identical. */
export type MyScheduleEntry = { date: string; service: string; kind: 'preaching' | 'singing'; role: string; roleKey: string };

/** Mirrors MyScheduleHistory in backend/src/services/mySchedules.ts. */
export type MyScheduleHistory = { past: MyScheduleEntry[]; servedBefore: boolean };

export type MonthGroup = { month: string; entries: MyScheduleEntry[] };

const dayFormatter = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const monthFormatter = new Intl.DateTimeFormat('ro-RO', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** A YYYY-MM-DD date read as a calendar day, so no time zone can move it. */
function utcDay(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatEntryDay(isoDate: string): string {
  return dayFormatter.format(utcDay(isoDate));
}

/** Groups entries (already sorted by date) under month headings, in order. */
export function groupByMonth(entries: MyScheduleEntry[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const entry of entries) {
    const month = monthFormatter.format(utcDay(entry.date));
    const last = groups[groups.length - 1];
    if (last?.month === month) last.entries.push(entry);
    else groups.push({ month, entries: [entry] });
  }
  return groups;
}
