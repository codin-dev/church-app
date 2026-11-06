const bucharestFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Registry year and date for an instant, always in Bucharest time (never server-local or UTC). */
export function registryDateFor(now: Date): { year: number; date: string } {
  const date = bucharestFormat.format(now);
  return { year: Number(date.slice(0, 4)), date };
}

/** `Nr. 147 / 22.10.2026` from a number and a yyyy-mm-dd date. */
export function formatRegistryNumber(number: number, date: string): string {
  const [y, m, d] = date.split('-');
  return `Nr. ${number} / ${d}.${m}.${y}`;
}

/** `22.10.2026` from a yyyy-mm-dd registry date. */
export function formatRegistryDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}
