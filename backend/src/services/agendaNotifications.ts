import { formatted, readRules } from './notifications/rules';
import { dispatch } from './notifications/dispatch';
import { ApprovalAlertRepository } from '../repositories/ApprovalAlertRepository';
import { defaults } from './approvalRules';
import { AgendaEventRow } from '../repositories/AgendaRepository';
import { formatWhen } from './agendaDates';
import { Logger } from '../utils/logger';

/**
 * Notifications that keep the pastors told about each other's agenda changes, so nobody has to call the others.
 * Wait for persistence. Provider failures are handled separately by the worker.
 */

const logger = new Logger('AgendaNotifications');
const recipients = new ApprovalAlertRepository();
const AGENDA_URL = '/dashboard/agenda';
const VIEW_PERMISSION = 'view_agenda';

export type AgendaChange = 'created' | 'updated' | 'deleted';

async function enqueueChange(name: string, task: () => Promise<unknown>): Promise<void> {
  await task().catch(() => logger.error(`Agenda notification failed: ${name}`));
}

function whenAndWhere(event: AgendaEventRow): string {
  const when = formatWhen(event.event_date, event.start_time);
  return event.location ? `${when} · ${event.location}` : when;
}

export function changeMessageBody(change: AgendaChange, event: AgendaEventRow, actorName: string): string {
  return formatted(defaults, change, { actor: actorName, event: event.title, when: whenAndWhere(event) }).body;
}

export function reminderMessageBody(events: AgendaEventRow[]): string {
  const lines = events.map(event => `${event.start_time ?? 'Toată ziua'} – ${event.title}`);
  const more = lines.length > 4 ? `\n…și încă ${lines.length - 4}` : '';
  return lines.slice(0, 4).join('\n') + more;
}

async function announce(id: AgendaChange | 'reminder', values: Record<string, string>, tag: string, except?: number) {
  const { rules } = await readRules();
  const rule = formatted(rules, id, values);
  const people = await recipients.approvers(VIEW_PERMISSION);
  await dispatch(rule, people.filter(person => person.id !== except), {
    path: AGENDA_URL, tag, permission: VIEW_PERMISSION, footer: rules.find(item => item.id === 'footer')!.message,
  });
}

export const agendaNotifications = {
  changed(change: AgendaChange, event: AgendaEventRow, actor: { id: number; name: string }): Promise<void> {
    return enqueueChange(change, () => announce(change, {
      actor: actor.name, event: event.title, when: whenAndWhere(event),
    }, `agenda-${event.id}`, actor.id));
  },

  async remind(events: AgendaEventRow[]): Promise<void> {
    if (!events.length) return;
    await announce('reminder', { count: String(events.length), events: reminderMessageBody(events) },
      `agenda-reminder-${events[0].event_date}`);
  },
};
