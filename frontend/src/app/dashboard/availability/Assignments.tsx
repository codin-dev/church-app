import { TriangleAlert } from 'lucide-react';
import type { Absence } from '@/lib/api/availability';
import { formatEntryDay, type MyScheduleEntry } from '@/lib/mySchedules';
import { groupDates, marker, unavailable } from '@/lib/personalCalendar';
import { formatServiceLabel } from '@/lib/serviceLabel';
import { markers } from './MonthCalendar';

export default function Assignments({ entries, absences, showDate = true, onSelect }: {
  entries: MyScheduleEntry[];
  absences: Absence[];
  showDate?: boolean;
  onSelect?: (date: string) => void;
}) {
  return <ul className="divide-y divide-line">
    {[...groupDates(entries)].map(([date, items]) => {
      const conflict = unavailable(absences, date);
      const content = <>
        {showDate && <span className="block font-semibold first-letter:uppercase">{formatEntryDay(date)} {date.slice(0, 4)}</span>}
        {items.map((entry, index) => <span key={index} className="flex items-center gap-2 mt-1 text-sm text-slate-700">
          <span className={'shrink-0 size-2 rounded-full ' + markers[marker(entry)].color}/>
          {formatServiceLabel(entry.service)} · {entry.role}
        </span>)}
        {conflict && <span className="flex gap-1 items-center text-rose-800 text-sm mt-1">
          <TriangleAlert size={15}/>Indisponibil în această zi
        </span>}
      </>;
      return <li key={date}>{onSelect ?
        <button className="block text-left w-full py-3 hover:bg-slate-50 rounded-lg" onClick={() => onSelect(date)}>{content}</button>
        : <div className="py-2">{content}</div>}</li>;
    })}
  </ul>;
}
