/**
 * Dates for the pastors' agenda. Events are kept as a local day and time in Romania;
 * these helpers turn "now" into that local day and local times into UTC instants.
 */

export const AGENDA_TIME_ZONE = 'Europe/Bucharest';
/** Local hour from which the day-before reminders go out */
export const REMINDER_HOUR = 18;

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: AGENDA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

const dayFormatter = new Intl.DateTimeFormat('ro-RO', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
});

function localParts(instant: Date): Record<string, number> {
  const parts: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return parts;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** The day ('YYYY-MM-DD') and hour it is in Romania at that instant. */
export function localNow(instant: Date = new Date()): { date: string; hour: number } {
  const p = localParts(instant);
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, hour: p.hour };
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The UTC instant of a local day and time ('HH:MM' or 'HH:MM:SS') in Romania, daylight saving included. */
export function localToUtc(isoDate: string, time: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  // Two passes settle the offset, also on the days the clocks change
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(guess));
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return new Date(guess);
}

/**
 * True when the day-before reminder would come too late to matter: the event is today or already past,
 * or it is tomorrow and reminders already went out for today. The push sent on adding it is enough then.
 */
export function reminderAlreadyCovered(eventDate: string, instant: Date = new Date()): boolean {
  const now = localNow(instant);
  if (eventDate <= now.date) return true;
  return eventDate === addDays(now.date, 1) && now.hour >= REMINDER_HOUR;
}

/** "sâmbătă, 15 noiembrie, ora 15:00" (without the hour for a whole-day event) */
export function formatWhen(isoDate: string, startTime: string | null): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const dayText = dayFormatter.format(new Date(Date.UTC(year, month - 1, day)));
  return startTime ? `${dayText}, ora ${startTime.slice(0, 5)}` : dayText;
}
