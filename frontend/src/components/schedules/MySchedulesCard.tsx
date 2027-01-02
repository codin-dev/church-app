'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CalendarClock, ChevronDown } from 'lucide-react';
import { mySchedulesApi } from '@/lib/api/mySchedules';
import type { MyScheduleEntry } from '@/lib/mySchedules';
import ScheduleEntryList from './ScheduleEntryList';

type Loaded = { upcoming: MyScheduleEntry[]; past: MyScheduleEntry[] };

/**
 * Home page card: the person's own dates, read-only. Shown to people with a date ahead or who served
 * at least once before, also when nothing is coming up; the last months sit under "Anterioare", closed at first.
 */
export default function MySchedulesCard() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([mySchedulesApi.list(), mySchedulesApi.history()])
      .then(([upcoming, { past, servedBefore }]) => {
        if (!cancelled && (upcoming.length > 0 || servedBefore)) setLoaded({ upcoming, past });
      })
      .catch(() => { /* the card is optional: stay hidden on errors */ });
    return () => { cancelled = true; };
  }, []);

  if (!loaded) return null;
  const { upcoming, past } = loaded;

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
      <Link href="/dashboard/availability" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink mb-2">Gestionează indisponibilitățile mele →</Link>
      {upcoming.length > 0 ? (
        <ScheduleEntryList entries={upcoming} />
      ) : (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-base text-slate-700">
          Nu sunteți programat în perioada următoare. Când veți fi programat, data va apărea aici.
        </p>
      )}
      {past.length > 0 && (
        <details className="group mt-5 border-t border-line pt-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
            <span>Anterioare <span className="font-normal text-slate-600">(ultimele 3 luni)</span></span>
            <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-3">
            <ScheduleEntryList entries={past} muted />
          </div>
        </details>
      )}
    </section>
  );
}
