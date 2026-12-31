import { inTransaction } from '../access/transaction';
import { randomBytes } from 'crypto';
import { AgendaCategory, AgendaEventRow, AgendaEventValues, AgendaPerson, AgendaRepository } from '../repositories/AgendaRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { hasPermission } from '../access/checks';
import { isModuleOn } from '../modules/moduleState';
import { REMINDER_HOUR, addDays, localNow, reminderAlreadyCovered } from './agendaDates';
import { buildIcsFeed } from './agendaIcs';
import { AgendaChange, agendaNotifications } from './agendaNotifications';
import { loadLeaderWords } from './leaderWords';

export const AGENDA_CATEGORIES: AgendaCategory[] = ['wedding', 'funeral', 'baptism', 'blessing', 'visit', 'meeting', 'service', 'other'];

/** An agenda event as the page shows it. */
export interface AgendaEventDto {
  id: number;
  title: string;
  category: AgendaCategory;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  responsibleUserId: number | null;
  responsibleName: string | null;
  createdBy: number | null;
  createdByName: string | null;
}

export type AgendaEventInput = AgendaEventValues;

interface Actor {
  id: number;
}

const MAX_RANGE_DAYS = 450;
/** The phone calendar gets a little of the past and everything ahead */
const FEED_PAST_DAYS = 90;
const FEED_FUTURE_DAYS = 3 * 365;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function toAgendaEventDto(row: AgendaEventRow): AgendaEventDto {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    eventDate: row.event_date,
    startTime: row.start_time,
    endTime: row.end_time,
    location: row.location,
    notes: row.notes,
    responsibleUserId: row.responsible_user_id,
    responsibleName: row.responsible_name,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
  };
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
}

/** Whether pastors should hear about an edit: only what changes their plans. */
function plansChanged(before: AgendaEventRow, after: AgendaEventRow): boolean {
  return before.title !== after.title || before.event_date !== after.event_date || before.start_time !== after.start_time
    || before.end_time !== after.end_time || before.location !== after.location;
}

export class AgendaService {
  constructor(
    private repository = new AgendaRepository(),
    private notifications = agendaNotifications,
    private moduleOn: () => Promise<boolean> = () => isModuleOn('agenda'),
  ) {}

  async list(from: string, to: string): Promise<AgendaEventDto[]> {
    if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || daysBetween(from, to) < 0) {
      throw new ValidationError('Interval de date invalid');
    }
    if (daysBetween(from, to) > MAX_RANGE_DAYS) throw new ValidationError('Intervalul este prea mare');
    return (await this.repository.list(from, to)).map(toAgendaEventDto);
  }

  /** The people an event can be given to: everyone who sees the agenda. */
  async people(): Promise<AgendaPerson[]> {
    return this.repository.findPeopleWithPermission('view_agenda');
  }

  async create(input: AgendaEventInput, actor: Actor): Promise<AgendaEventDto> {
    return inTransaction(async () => {
      await this.checkResponsible(input.responsibleUserId);
      const row = await this.repository.create(input, actor.id, reminderAlreadyCovered(input.eventDate));
      await this.announce('created', row, actor);
      return toAgendaEventDto(row);
    });

  }

  async update(id: number, input: AgendaEventInput, actor: Actor): Promise<AgendaEventDto> {
    return inTransaction(async () => {
      const before = await this.findRow(id);
      if (input.responsibleUserId !== before.responsible_user_id) await this.checkResponsible(input.responsibleUserId);
      const dateMoved = before.event_date !== input.eventDate;
      const row = await this.repository.update(id, input, actor.id, dateMoved, reminderAlreadyCovered(input.eventDate));
      if (plansChanged(before, row)) await this.announce('updated', row, actor);
      return toAgendaEventDto(row);
    });

  }

  async delete(id: number, actor: Actor): Promise<void> {
    return inTransaction(async () => {
      const row = await this.findRow(id);
      await this.repository.delete(id);
      // Nobody needs to hear that something already past was tidied away
      if (row.event_date >= localNow().date) await this.announce('deleted', row, actor);
    });

  }

  /** The evening before, once a day: tells everyone what tomorrow holds. Runs from a timer. */
  async sendDueReminders(instant: Date = new Date()): Promise<number> {
    const now = localNow(instant);
    if (now.hour < REMINDER_HOUR) return 0;
    // Switched off: leave the reminders unclaimed, so they still go out if it is switched back on in time
    if (!(await this.moduleOn())) return 0;
    return inTransaction(async () => {
      const events = await this.repository.claimReminders(addDays(now.date, 1));
      await this.notifications.remind(events);
      return events.length;
    });

  }

  /** The secret link of the user's phone calendar; a new one stops the old one. */
  async feedToken(userId: number, renew: boolean): Promise<string> {
    const existing = renew ? null : await this.repository.findFeedToken(userId);
    if (existing) return existing;
    const token = randomBytes(24).toString('hex');
    await this.repository.saveFeedToken(userId, token);
    return token;
  }

  /** The iCal feed for a secret link, or null when the link is unknown or its owner lost the agenda. */
  async feed(token: string): Promise<string | null> {
    const owner = await this.repository.useFeedToken(token);
    if (!owner || !hasPermission(owner, 'view_agenda')) return null;
    const today = localNow().date;
    const rows = await this.repository.list(addDays(today, -FEED_PAST_DAYS), addDays(today, FEED_FUTURE_DAYS));
    return buildIcsFeed(rows.map(row => ({
      id: row.id, title: row.title, eventDate: row.event_date, startTime: row.start_time, endTime: row.end_time,
      location: row.location, notes: row.notes, updatedAt: row.updated_at,
    })), (await loadLeaderWords()).ofThePlural);
  }

  private async findRow(id: number): Promise<AgendaEventRow> {
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundError('Evenimentul nu există');
    return row;
  }

  private async checkResponsible(userId: number | null): Promise<void> {
    if (userId === null) return;
    const people = await this.people();
    if (!people.some(person => person.user_id === userId)) {
      throw new ValidationError('Persoana aleasă nu are acces la agendă');
    }
  }

  private async announce(change: AgendaChange, row: AgendaEventRow, actor: Actor): Promise<void> {
    const name = (await this.repository.findPersonName(actor.id)) ?? 'Cineva';
    await this.notifications.changed(change, row, { id: actor.id, name });
  }
}
