import { formatEntryDay, groupByMonth, type MyScheduleEntry } from '@/lib/mySchedules';

/** Dates under month headings, in the order given. */
export default function ScheduleEntryList({ entries, muted = false }: { entries: MyScheduleEntry[]; muted?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      {groupByMonth(entries).map(group => (
        <div key={group.month}>
          <h3 className={`mb-2 text-sm font-semibold uppercase tracking-wide ${muted ? 'text-slate-500' : 'text-brand-ink'}`}>{group.month}</h3>
          <ul className="flex flex-col gap-2">
            {group.entries.map(entry => (
              <li key={`${entry.date}-${entry.service}-${entry.roleKey}`} className={`rounded-xl border border-line px-4 py-3 ${muted ? 'bg-slate-50' : ''}`}>
                <p className={`text-lg font-semibold first-letter:uppercase ${muted ? 'text-slate-700' : 'text-slate-900'}`}>{formatEntryDay(entry.date)}</p>
                <p className="text-base text-slate-700">{entry.role} · {entry.service}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
