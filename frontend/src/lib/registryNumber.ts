/** `Nr. 147 / 22.10.2026` from a registry number and its yyyy-mm-dd date; empty when not registered. */
export function formatRegistryNumber(number: number | null | undefined, date: string | null | undefined): string {
  if (!number || !date) return '';
  const [y, m, d] = date.slice(0, 10).split('-');
  return `Nr. ${number} / ${d}.${m}.${y}`;
}

/** `22.10` from a yyyy-mm-dd date. */
export function formatDayMonth(date: string): string {
  const [, m, d] = date.slice(0, 10).split('-');
  return `${d}.${m}`;
}

/** Today's yyyy-mm-dd in Europe/Bucharest, the registry's calendar. */
export function registryToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(now);
}
