import { PushService } from './PushService';
import { AgendaEventRow } from '../repositories/AgendaRepository';
import { formatWhen } from './agendaDates';
import { Logger } from '../utils/logger';

/**
 * Pushes that keep the pastors told about each other's agenda changes, so nobody has to call the others.
 * They run in the background: a failed push never fails the change.
 */

const logger = new Logger('AgendaNotifications');
const pushService = new PushService();
const AGENDA_URL = '/dashboard/agenda';
const VIEW_PERMISSION = 'view_agenda';

export type AgendaChange = 'created' | 'updated' | 'deleted';

const TITLES: Record<AgendaChange, string> = {
  created: 'Agenda: eveniment nou',
  updated: 'Agenda: eveniment modificat',
  deleted: 'Agenda: eveniment anulat',
};

const VERBS: Record<AgendaChange, string> = {
  created: 'a adăugat',
  updated: 'a modificat',
  deleted: 'a anulat',
};

function inBackground(name: string, task: () => Promise<unknown>): void {
  void task().catch(error => logger.error(`Agenda push failed: ${name}`, error as Error));
}

function whenAndWhere(event: AgendaEventRow): string {
  const when = formatWhen(event.event_date, event.start_time);
  return event.location ? `${when} · ${event.location}` : when;
}

export function changeMessageBody(change: AgendaChange, event: AgendaEventRow, actorName: string): string {
  return `${actorName} ${VERBS[change]}: ${event.title}\n${whenAndWhere(event)}`;
}

export function reminderMessageBody(events: AgendaEventRow[]): string {
  const lines = events.map(event => `${event.start_time ?? 'Toată ziua'} – ${event.title}`);
  const more = lines.length > 4 ? `\n…și încă ${lines.length - 4}` : '';
  return lines.slice(0, 4).join('\n') + more;
}

export const agendaNotifications = {
  /** Everyone with the agenda hears about it, except the one who made the change. */
  changed(change: AgendaChange, event: AgendaEventRow, actor: { id: number; name: string }): void {
    inBackground(change, () => pushService.sendToPermission(VIEW_PERMISSION, {
      title: TITLES[change],
      body: changeMessageBody(change, event, actor.name),
      url: AGENDA_URL,
      tag: `agenda-${event.id}`,
    }, actor.id));
  },

  /** The evening before: what is on the agenda tomorrow. */
  async remind(events: AgendaEventRow[]): Promise<void> {
    if (events.length === 0) return;
    await pushService.sendToPermission(VIEW_PERMISSION, {
      title: events.length === 1 ? 'Mâine în agendă' : `Mâine în agendă: ${events.length} evenimente`,
      body: reminderMessageBody(events),
      url: AGENDA_URL,
      tag: `agenda-reminder-${events[0].event_date}`,
    });
  },
};
