'use client';

import { MapPin } from 'lucide-react';
import type { AgendaEvent } from '@/lib/api/agenda';
import { CATEGORIES, fromIso, groupLabel, timeText, weekdayShort } from './agendaDisplay';

interface AgendaListProps {
  events: AgendaEvent[];
  today: string;
  onOpen: (event: AgendaEvent) => void;
  /** Off for a single day, where "Azi" or "Trecute" adds nothing */
  headings?: boolean;
}

function EventRow({ event, today, onOpen }: { event: AgendaEvent; today: string; onOpen: (event: AgendaEvent) => void }) {
  const { icon: Icon, tile } = CATEGORIES[event.category];
  const isToday = event.eventDate === today;
  return (
    <li>
      <button type="button" onClick={() => onOpen(event)}
        className="flex w-full items-center gap-4 rounded-2xl border border-line bg-surface p-3 text-left shadow-sm transition hover:border-line-strong active:bg-slate-50">
        <div className={`flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl ${isToday ? 'bg-brand text-white' : 'bg-slate-100 text-ink'}`}>
          <span className="text-xs font-semibold uppercase">{weekdayShort(event.eventDate)}</span>
          <span className="text-2xl font-bold leading-none">{fromIso(event.eventDate).getDate()}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-lg font-semibold leading-snug text-ink">{event.title}</p>
          <p className="mt-0.5 text-base text-ink-soft">{timeText(event)}</p>
          {event.location && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-ink-muted">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden /> {event.location}
            </p>
          )}
        </div>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tile}`} aria-label={CATEGORIES[event.category].label}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      </button>
    </li>
  );
}

/** Upcoming events under plain headings: Azi, Mâine, this week, next week, then by month. */
export default function AgendaList({ events, today, onOpen, headings = true }: AgendaListProps) {
  const groups: { label: string; events: AgendaEvent[] }[] = [];
  for (const event of events) {
    const label = groupLabel(event.eventDate, today);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.events.push(event);
    else groups.push({ label, events: [event] });
  }

  return (
    <div className="space-y-6">
      {groups.map(group => (
        <section key={group.label}>
          {headings && <h2 className="sticky top-0 z-10 -mx-1 bg-ground/95 px-1 py-2 text-sm font-bold uppercase tracking-wide text-ink-soft backdrop-blur">
            {group.label}
          </h2>}
          <ul className="space-y-2">
            {group.events.map(event => <EventRow key={event.id} event={event} today={today} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
