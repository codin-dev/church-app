'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AgendaEvent } from '@/lib/api/agenda';
import { monthTitle, toIso } from './agendaDisplay';
import AgendaList from './AgendaList';

interface AgendaMonthProps {
  year: number;
  month: number;
  events: AgendaEvent[];
  today: string;
  selectedDay: string;
  onSelectDay: (iso: string) => void;
  onMonthChange: (year: number, month: number) => void;
  onOpen: (event: AgendaEvent) => void;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Month grid with a dot per busy day; the chosen day's events are listed underneath. */
export default function AgendaMonth({ year, month, events, today, selectedDay, onSelectDay, onMonthChange, onOpen }: AgendaMonthProps) {
  const first = new Date(year, month, 1);
  const leading = (first.getDay() + 6) % 7; // weeks start on Monday
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => toIso(new Date(year, month, i + 1))),
  ];
  const counts = new Map<string, number>();
  for (const event of events) counts.set(event.eventDate, (counts.get(event.eventDate) ?? 0) + 1);
  const dayEvents = events.filter(event => event.eventDate === selectedDay);

  const shift = (delta: number) => {
    const target = new Date(year, month + delta, 1);
    onMonthChange(target.getFullYear(), target.getMonth());
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" onClick={() => shift(-1)} aria-label="Luna trecută"
            className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-slate-100"><ChevronLeft className="h-6 w-6" /></button>
          <h2 className="text-lg font-semibold text-ink">{monthTitle(year, month)}</h2>
          <button type="button" onClick={() => shift(1)} aria-label="Luna viitoare"
            className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-slate-100"><ChevronRight className="h-6 w-6" /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-sm font-semibold text-ink-muted">
          {WEEKDAYS.map((day, i) => <div key={i} className="py-1">{day}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((iso, i) => iso === null ? <div key={`empty-${i}`} /> : (
            <button key={iso} type="button" onClick={() => onSelectDay(iso)} aria-pressed={iso === selectedDay}
              aria-label={`${Number(iso.slice(8))}${counts.get(iso) ? `, ${counts.get(iso)} evenimente` : ''}`}
              className={`flex h-12 flex-col items-center justify-center rounded-xl text-base transition ${
                iso === selectedDay ? 'bg-brand text-white' : iso === today ? 'bg-brand-50 font-bold text-brand-ink' : 'text-ink hover:bg-slate-100'}`}>
              {Number(iso.slice(8))}
              <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${counts.get(iso) ? (iso === selectedDay ? 'bg-white' : 'bg-accent') : 'bg-transparent'}`} />
            </button>
          ))}
        </div>
      </div>
      {dayEvents.length > 0
        ? <AgendaList events={dayEvents} today={today} onOpen={onOpen} headings={false} />
        : <p className="py-4 text-center text-base text-ink-muted">Nimic în agendă în această zi.</p>}
    </div>
  );
}
