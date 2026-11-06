'use client';

import { Eye, Pencil, Trash2 } from 'lucide-react';
import { Event } from '@/lib/eventApi';
import ActionsMenu from '@/components/ui/ActionsMenu';
import { listThClass } from '@/components/ui/SortableHeader';
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS, formatEventDate, getEventDisplayInfo } from './eventDisplay';

interface EventsListProps {
  events: Event[];
  onView: (event: Event) => void;
  onEdit: (event: Event) => void;
  onDelete: (event: Event) => void;
}

function TypeIcon({ event }: { event: Event }) {
  const Icon = EVENT_TYPE_ICONS[event.event_type];
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-ink" aria-hidden="true">
      <Icon className="h-5 w-5" />
    </span>
  );
}

/**
 * Phones: one row per event (icon, headline, people, date, "⋮").
 * Tablet: event, date, "⋮". Desktop adds the officiating ministers column.
 * Clicking a row opens the details dialog.
 */
export default function EventsList({ events, onView, onEdit, onDelete }: EventsListProps) {
  const menu = (event: Event) => (
    <ActionsMenu
      label={`Acțiuni pentru ${getEventDisplayInfo(event).title}`}
      items={[
        { label: 'Vezi detalii', icon: Eye, onClick: () => onView(event) },
        { label: 'Editează', icon: Pencil, onClick: () => onEdit(event) },
        { label: 'Șterge', icon: Trash2, danger: true, onClick: () => onDelete(event) },
      ]}
    />
  );

  return (
    <>
      <ul className="-my-2 divide-y divide-line sm:hidden">
        {events.map((event) => {
          const info = getEventDisplayInfo(event);
          return (
            <li key={event.id} onClick={() => onView(event)} className="flex cursor-pointer items-center gap-3 py-3 active:bg-slate-50">
              <TypeIcon event={event} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-ink">{info.title}</p>
                {info.subtitle && <p className="truncate text-sm text-slate-600">{info.subtitle}</p>}
                <p className="text-xs text-slate-500">{formatEventDate(event.event_date)}</p>
              </div>
              {menu(event)}
            </li>
          );
        })}
      </ul>

      <table className="hidden w-full table-fixed sm:table">
        <thead className="bg-slate-50">
          <tr>
            <th className={`${listThClass} w-[62%] lg:w-[46%]`}>Eveniment</th>
            <th className={`${listThClass} w-[26%] lg:w-[16%]`}>Dată</th>
            <th className={`${listThClass} hidden lg:table-cell lg:w-[30%]`}>Slujitori</th>
            <th className={`${listThClass} w-[12%] lg:w-[8%]`}><span className="sr-only">Acțiuni</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {events.map((event) => {
            const info = getEventDisplayInfo(event);
            return (
              <tr key={event.id} onClick={() => onView(event)} className="cursor-pointer hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <TypeIcon event={event} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{info.title}</p>
                      <p className="truncate text-sm text-slate-500">{info.subtitle || EVENT_TYPE_LABELS[event.event_type]}</p>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700">{formatEventDate(event.event_date)}</td>
                <td className="hidden truncate px-4 py-3 text-sm text-slate-600 lg:table-cell" title={event.officiating_ministers || undefined}>
                  {event.officiating_ministers || <span className="text-slate-400">—</span>}
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex justify-end">{menu(event)}</div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
