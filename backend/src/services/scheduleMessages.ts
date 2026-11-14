import type { PushMessage } from './PushService';
import { MyScheduleEntry, sortEntries } from './mySchedules';
import type { MemberChange, ScheduleKind } from './scheduleReconcile';

/** Message texts for schedule notifications. Only the recipient's own dates, never other people's names. */

const dayFormatter = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDayFormatter = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

const SMS_MAX = 160;
const PUSH_LINES = 3;

function utcDay(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

const formatDay = (isoDate: string) => dayFormatter.format(utcDay(isoDate));

/** SMS stay plain ASCII: a single diacritic makes the provider split the text into 70-character parts. */
function plain(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[–—]/g, '-').replace(/[^\x20-\x7E]/g, '');
}

const isFirstPublish = (change: MemberChange, firstPublish: boolean) => firstPublish && change.removed.length === 0;

export function emailFor(kind: ScheduleKind, change: MemberChange, firstPublish: boolean): { subject: string; text: string } {
  const subject = isFirstPublish(change, firstPublish)
    ? `Programare: ${kind === 'preaching' ? 'Predică și Îndemn' : 'Cântări'}`
    : 'Modificare în programare';
  const line = (entry: MyScheduleEntry) => `- ${entry.role}, ${formatDay(entry.date)} (${entry.service})`;
  const parts = ['Bună ziua,'];
  if (change.added.length > 0) parts.push(`Ați fost programat:\n${sortEntries(change.added).map(line).join('\n')}`);
  if (change.removed.length > 0) parts.push(`Nu mai sunteți programat:\n${sortEntries(change.removed).map(line).join('\n')}`);
  parts.push('Programările dumneavoastră se văd și pe pagina de start a aplicației.');
  return { subject, text: parts.join('\n\n') };
}

export function pushFor(kind: ScheduleKind, change: MemberChange, firstPublish: boolean): PushMessage {
  const line = (entry: MyScheduleEntry) => `${entry.role} – ${formatDay(entry.date)} (${entry.service})`;
  const lines = [
    ...sortEntries(change.added).map(line),
    ...sortEntries(change.removed).map(entry => `Anulat: ${line(entry)}`),
  ];
  const more = lines.length > PUSH_LINES ? `\n…și încă ${lines.length - PUSH_LINES}` : '';
  return {
    title: isFirstPublish(change, firstPublish) ? 'Ați fost programat să slujiți' : 'S-a schimbat programarea dumneavoastră',
    body: lines.slice(0, PUSH_LINES).join('\n') + more,
    url: '/dashboard',
    tag: `schedule-${kind}`,
  };
}

const keyOf = (entry: MyScheduleEntry) => `${entry.kind}|${entry.date}|${entry.service}|${entry.roleKey}`;

/** One short SMS for everything that changed for one person (possibly several changes merged); '' when it all cancels out. */
export function smsFor(changes: MemberChange[]): string {
  const allAdded = changes.flatMap(change => change.added);
  const allRemoved = changes.flatMap(change => change.removed);
  const addedKeys = new Set(allAdded.map(keyOf));
  const removedKeys = new Set(allRemoved.map(keyOf));
  const added = sortEntries(allAdded.filter(entry => !removedKeys.has(keyOf(entry))));
  const removed = sortEntries(allRemoved.filter(entry => !addedKeys.has(keyOf(entry))));
  if (added.length === 0 && removed.length === 0) return '';
  const lead = added.length > 0 && removed.length > 0 ? 'Programarea s-a schimbat'
    : added.length > 0 ? 'Programare' : 'Nu mai sunteti programat';
  const shown = added[0] ?? removed[0];
  const others = (added.length > 0 ? added.length : removed.length) - 1;
  const when = `${shortDayFormatter.format(utcDay(shown.date)).replace(',', '')}, ${shown.service}`;
  const tail = `${others > 0 ? ` (+${others} date)` : ''}. Detalii in aplicatie.`;
  const full = plain(`${lead}: ${shown.role}, ${when}${tail}`);
  return full.length <= SMS_MAX ? full : plain(`${lead}: ${when}${tail}`).slice(0, SMS_MAX);
}
