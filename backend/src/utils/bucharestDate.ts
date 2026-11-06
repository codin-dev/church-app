/** The church's calendar: "today" and "this month" are decided in Europe/Bucharest, not in UTC. */
export const CHURCH_TIME_ZONE = 'Europe/Bucharest';

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CHURCH_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Today's date in Bucharest as YYYY-MM-DD. */
export function todayInBucharest(now: Date = new Date()): string {
  const parts = Object.fromEntries(formatter.formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
