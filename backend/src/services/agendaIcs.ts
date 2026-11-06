import { addDays, localToUtc } from './agendaDates';

/** What a phone calendar needs to show one agenda event. */
export interface IcsEvent {
  id: number;
  title: string;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  updatedAt: Date;
}

/** The name a phone calendar shows: «Agenda pastorilor», or the church's own word for its leaders */
export const feedName = (ofThePlural: string) => `Agenda ${ofThePlural}`;
/** An event with a start and no end lasts this long in the phone calendar */
const DEFAULT_DURATION_MS = 60 * 60 * 1000;

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function utcStamp(instant: Date): string {
  return instant.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Lines longer than 75 bytes are folded with CRLF + space (RFC 5545 §3.1), without splitting a character. */
function fold(line: string): string {
  const chunks: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > (chunks.length ? 74 : 75)) {
      chunks.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  chunks.push(current);
  return chunks.join('\r\n ');
}

function eventLines(event: IcsEvent): string[] {
  const lines = [
    'BEGIN:VEVENT',
    `UID:agenda-${event.id}@chapp`,
    `DTSTAMP:${utcStamp(event.updatedAt)}`,
    `LAST-MODIFIED:${utcStamp(event.updatedAt)}`,
  ];
  if (event.startTime) {
    const start = localToUtc(event.eventDate, event.startTime);
    const end = event.endTime ? localToUtc(event.eventDate, event.endTime) : new Date(start.getTime() + DEFAULT_DURATION_MS);
    lines.push(`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(end)}`);
  } else {
    lines.push(
      `DTSTART;VALUE=DATE:${event.eventDate.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(event.eventDate, 1).replace(/-/g, '')}`
    );
  }
  lines.push(`SUMMARY:${escapeText(event.title)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.notes) lines.push(`DESCRIPTION:${escapeText(event.notes)}`);
  lines.push('END:VEVENT');
  return lines;
}

/** The whole iCal feed a phone calendar subscribes to. */
export function buildIcsFeed(events: IcsEvent[], ofThePlural = 'pastorilor'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//chapp//Agenda pastorilor//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(feedName(ofThePlural))}`,
    'X-WR-TIMEZONE:Europe/Bucharest',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...events.flatMap(eventLines),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
