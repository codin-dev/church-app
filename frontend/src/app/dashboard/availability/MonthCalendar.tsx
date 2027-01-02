import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import type { MyScheduleEntry } from '@/lib/mySchedules';
import type { Availability } from '@/lib/api/availability';
import { dateLabel, groupDates, includesDay, marker, monthCells, shiftMonth, unavailable, type Selection } from '@/lib/personalCalendar';
import { formatServiceLabel } from '@/lib/serviceLabel';

export const markers = {
  singing: { name: 'Cântări', color: 'bg-blue-600' },
  sermon: { name: 'Predică', color: 'bg-violet-600' },
  exhortation: { name: 'Îndemn', color: 'bg-teal-600' },
  other: { name: 'Altă slujire', color: 'bg-slate-600' },
};
const monthLabel = new Intl.DateTimeFormat('ro-RO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const nav = 'grid place-items-center size-11 rounded-xl hover:bg-slate-100 disabled:opacity-30';

type Props = {
  month: string;
  today: string;
  entries: MyScheduleEntry[];
  availability: Availability;
  selection: Selection | null;
  changeMonth: (month: string) => void;
  select: (date: string) => void;
  reset: () => void;
};

export default function MonthCalendar({ month, today, entries, availability, selection, changeMonth, select, reset }: Props) {
  const dates = groupDates(entries);
  const current = today.slice(0, 7);
  const kinds = new Set(entries.map(marker));
  const historyStart = new Date(today);
  historyStart.setUTCMonth(historyStart.getUTCMonth() - 3);
  const earliest = historyStart.toISOString().slice(0, 10);
  return <section aria-label="Calendar lunar" className="rounded-2xl bg-white border border-line shadow-sm px-1.5 sm:px-5 py-3 sm:py-5">
    <div className="flex items-center px-1 sm:px-0 mb-2">
      <h2 aria-live="polite" className="first-letter:uppercase font-semibold text-base sm:text-xl flex-1">
        {monthLabel.format(new Date(month + '-01'))}
      </h2>
      <button onClick={reset} className="min-h-11 px-2 text-sm text-brand-ink font-semibold rounded-lg hover:bg-slate-100">Azi</button>
      <button className={nav} aria-label="Luna anterioară" disabled={month <= earliest.slice(0, 7)}
        onClick={() => changeMonth(shiftMonth(month, -1))}><ChevronLeft size={20}/></button>
      <button className={nav} aria-label="Luna următoare" disabled={month === '9999-12'}
        onClick={() => changeMonth(shiftMonth(month, 1))}><ChevronRight size={20}/></button>
    </div>
    <div className="grid grid-cols-7 gap-y-1 text-center">
      {['Lu','Ma','Mi','Jo','Vi','Sâ','Du'].map(label =>
        <span key={label} className="py-1 text-xs font-semibold text-slate-500">{label}</span>)}
      {monthCells(month).map((day, i) => {
        if (!day) return <span key={i}/>;
        const items = dates.get(day) ?? [];
        const absent = unavailable(availability.absences, day);
        const conflict = absent && items.length > 0;
        const selected = selection && includesDay(selection, day);
        const edge = selected && (day === selection.start || day === selection.end);
        const state = edge ? 'rounded-xl bg-emerald-100 ring-2 ring-inset ring-emerald-700 text-emerald-950' :
          selected ? 'bg-emerald-50 text-emerald-900' : absent ? 'rounded-xl bg-rose-50 text-rose-900' :
          day < today ? 'text-slate-500' : 'text-ink hover:bg-slate-100 rounded-xl';
        const label = [dateLabel(day), ...items.map(e => e.role + ', ' + formatServiceLabel(e.service)),
          absent && 'Indisponibil', conflict && 'Conflict'].filter(Boolean).join(', ');
        return <button key={day} aria-label={label} aria-current={day === today ? 'date' : undefined}
          aria-pressed={!!selected} disabled={day < earliest} onClick={() => select(day)}
          className={'flex flex-col items-center justify-center min-h-12 sm:min-h-16 disabled:opacity-30 ' + state}>
          <span className={'grid place-items-center size-7 text-sm sm:text-base font-medium rounded-full ' +
            (day === today ? 'bg-brand text-white' : '')}>{Number(day.slice(-2))}</span>
          <span aria-hidden="true" className="flex items-center gap-0.5 h-3">
            {[...new Set(items.map(marker))].map(key => <span key={key} className={'size-1.5 rounded-full ' + markers[key].color}/>)}
            {conflict ? <TriangleAlert size={12} className="text-rose-700"/> :
              absent && <span className="h-1 w-3 rounded-full bg-rose-600"/>}
          </span>
        </button>;
      })}
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line mt-3 pt-3 mx-2 text-xs text-slate-700">
      {(Object.keys(markers) as (keyof typeof markers)[]).filter(key => kinds.has(key)).map(key =>
        <span className="flex items-center gap-1.5" key={key}>
          <span className={'size-2 rounded-full ' + markers[key].color}/>{markers[key].name}
        </span>)}
      <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded-full bg-rose-600"/>Indisponibil</span>
      <span className="flex items-center gap-1"><TriangleAlert size={14} className="text-rose-700"/>Conflict</span>
    </div>
    {month < current && <p className="text-xs text-slate-600 mt-3 mx-2">Poți consulta programările din ultimele 3 luni.</p>}
  </section>;
}
