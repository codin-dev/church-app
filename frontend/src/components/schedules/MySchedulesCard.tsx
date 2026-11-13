'use client';

import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { mySchedulesApi } from '@/lib/api/mySchedules';
import { formatEntryDay, groupByMonth, type MyScheduleEntry } from '@/lib/mySchedules';

/** Home page card: the person's own upcoming dates, read-only. Renders nothing when there are none. */
export default function MySchedulesCard() {
  const [entries, setEntries] = useState<MyScheduleEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    mySchedulesApi.list()
      .then(list => { if (!cancelled) setEntries(list); })
      .catch(() => { /* the card is optional: stay hidden on errors */ });
    return () => { cancelled = true; };
  }, []);

  if (entries.length === 0) return null;

  return (
    <section aria-labelledby="my-schedules-title" className="bg-white rounded-2xl shadow-sm p-6 border border-line mb-6">
      <div className="flex items-center gap-4 mb-4">
        <div className="bg-brand-50 text-brand-ink w-12 h-12 rounded-2xl flex items-center justify-center shrink-0">
          <CalendarClock className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <h2 id="my-schedules-title" className="text-lg font-semibold text-slate-900">Programările mele</h2>
          <p className="text-sm text-slate-600">Când sunteți programat să slujiți</p>
        </div>
      </div>
      <div className="flex flex-col gap-5">
        {groupByMonth(entries).map(group => (
          <div key={group.month}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-brand-ink">{group.month}</h3>
            <ul className="flex flex-col gap-2">
              {group.entries.map(entry => (
                <li key={`${entry.date}-${entry.service}-${entry.roleKey}`} className="rounded-xl border border-line px-4 py-3">
                  <p className="text-lg font-semibold text-slate-900 first-letter:uppercase">{formatEntryDay(entry.date)}</p>
                  <p className="text-base text-slate-700">{entry.role} · {entry.service}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
