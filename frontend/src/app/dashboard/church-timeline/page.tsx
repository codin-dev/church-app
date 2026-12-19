'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, CalendarOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { notify } from '@/components/feedback/feedback';
import EventDetailsModal from '@/components/EventDetailsModal';
import ListPageHeader from '@/components/ui/ListPageHeader';
import type { Event } from '@/lib/eventApi';
import TimelineEntries from './TimelineEntries';
import TimelineControls, { buttonClass, fieldClass } from './TimelineControls';
import TimelineSummary from './TimelineSummary';
import { entryMonth, membershipKinds, months, recordCount, registerKinds, type Entry, type Kind, type UndatedPage, type Year, type Years } from './timeline';
import { useTimelineRequest } from './useTimelineRequest';
import styles from './timeline.module.css';

const apiPath = '/church-timeline';
const currentYear = Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Europe/Bucharest' }).format());

interface Access {
  canViewMembers: boolean;
  canViewEvents: boolean;
}

export default function ChurchTimelinePage() {
  const { hasPermission, loading, user } = useAuth();
  const canViewMembers = hasPermission('view_members');
  const canViewEvents = hasPermission('view_events');

  return <div className="mx-auto max-w-6xl text-ink">
    <ListPageHeader title="Cronologia bisericii"
      subtitle="Intrările, plecările și revenirile membrilor, alături de evenimentele din registru." />
    {loading ? <p role="status">Se verifică accesul…</p>
      : canViewMembers || canViewEvents
        ? <Timeline key={`${user?.id}:${canViewMembers}:${canViewEvents}`}
            canViewMembers={canViewMembers} canViewEvents={canViewEvents} />
        : <p role="alert">Nu ai acces la cronologia bisericii.</p>}
  </div>;
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
    <p role="alert">{message}</p>
    <button type="button" className={buttonClass} onClick={retry}>Încearcă din nou</button>
  </div>;
}

function Timeline(access: Access) {
  const { data, failed, retry } = useTimelineRequest<Years>(apiPath + '/years');
  const [pickedYear, setYear] = useState<number>();
  const [eventId, setEventId] = useState<number | null>(null);
  const [undatedOpen, setUndatedOpen] = useState(false);

  if (failed) return <LoadError message="Lista anilor nu a putut fi încărcată." retry={retry} />;
  if (!data) return <p role="status">Se încarcă anii…</p>;

  const latest = data.years[0]?.year ?? currentYear;
  const last = Math.max(latest, currentYear);
  const first = Math.min(data.years.at(-1)?.year ?? currentYear, currentYear);
  const year = pickedYear ?? latest;
  return <>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <label htmlFor="timeline-year" className="text-sm font-medium">Anul</label>
        <select id="timeline-year" className={fieldClass + ' mt-1.5 block min-w-32'} value={year}
          onChange={event => { setEventId(null); setYear(Number(event.target.value)); }}>
          {Array.from({ length: last - first + 1 }, (_, index) => last - index).map(value =>
            <option key={value} value={value}>{value}</option>)}
        </select>
      </div>
      {data.undatedCount > 0 && <a className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-ink underline underline-offset-4"
        href="#timeline-undated" onClick={() => setUndatedOpen(true)}><CalendarOff size={17} aria-hidden="true" /> Înregistrări fără dată ({data.undatedCount})</a>}
    </div>
    <AnnualTimeline key={year} year={year} access={access} onEvent={setEventId} />
    {data.undatedCount > 0 && <UndatedTimeline access={access} onEvent={setEventId}
      open={undatedOpen} setOpen={setUndatedOpen} />}
    {access.canViewEvents && eventId !== null && <EventDetails key={eventId} id={eventId} close={() => setEventId(null)} />}
  </>;
}

function EventDetails({ id, close }: { id: number; close: () => void }) {
  const { data, failed } = useTimelineRequest<Event>('/events/' + id);

  useEffect(() => {
    if (!failed) return;
    notify.error('Detaliile evenimentului nu au putut fi încărcate.');
    close();
  }, [failed, close]);

  if (failed) return null;
  if (!data) return <p role="status" className="sr-only">Se încarcă detaliile evenimentului…</p>;
  return <EventDetailsModal isOpen event={data} onClose={close} />;
}

function AnnualTimeline({ year, access, onEvent }: { year: number; access: Access; onEvent: (id: number) => void }) {
  const { data, failed, retry } = useTimelineRequest<Year>(apiPath + '/years/' + year);
  const [month, setMonth] = useState(0);
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (month >= 11) setPlaying(false);
      setMonth(month + 1);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [month, playing]);

  function changeMonth(value: number) {
    setPlaying(false);
    setMonth(value);
  }

  function togglePlayback() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (month === 0 || month === 12) setMonth(1);
    setPlaying(true);
  }

  if (failed) return <LoadError message="Cronologia anului nu a putut fi încărcată." retry={retry} />;
  if (!data) return <p role="status">Se încarcă înregistrările anului {year}…</p>;

  const kinds = [
    ...(access.canViewMembers ? membershipKinds : []),
    ...(access.canViewEvents ? registerKinds : []),
  ];
  const byMonth = new Map<number, Entry[]>();
  let visibleCount = 0;
  for (const entry of data.entries) {
    const number = entryMonth(entry.date);
    if (!number || (month && number !== month) || (kind !== 'all' && entry.kind !== kind)) continue;
    const group = byMonth.get(number);
    if (group) group.push(entry);
    else byMonth.set(number, [entry]);
    visibleCount++;
  }

  return <div className="space-y-4">
    <section className="rounded-2xl border border-line bg-surface p-3 sm:p-5" aria-label="Navigare prin cronologie">
      <TimelineControls month={month} changeMonth={changeMonth} playing={playing} togglePlayback={togglePlayback}
        kind={kind} kinds={kinds} changeKind={value => { setPlaying(false); setKind(value); }} />
    </section>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <TimelineSummary year={data} kinds={kinds} />
      <section aria-labelledby="annual-entries" className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5 lg:col-start-1 lg:row-start-1">
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="annual-entries" className="font-display text-xl font-semibold">Înregistrări datate</h2>
          <p role="status" className="text-sm text-ink-soft">{month > 0 ? months[month - 1] + ' · ' : ''}{recordCount(visibleCount)}</p>
        </div>
        {!visibleCount ? <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong p-4 text-sm">
          <CalendarDays size={20} className="shrink-0 text-ink-soft" aria-hidden="true" />
          {data.totals.total === 0 ? `Nu există înregistrări datate în ${year}.`
            : month > 0 ? 'Nu există înregistrări pentru luna și tipul selectate.'
            : 'Nu există înregistrări de tipul selectat în acest an.'}
        </div> : <div key={month} className={playing ? styles.monthPlayback : undefined}>
          {[...byMonth].map(([number, entries]) => <section key={number} className="mb-5 last:mb-0">
            <h3 className="mb-3 text-sm font-semibold capitalize text-ink-soft">{months[number - 1]}</h3>
            <div className="relative before:absolute before:left-[17px] before:top-4 before:bottom-4 before:w-px before:bg-line">
              <TimelineEntries entries={entries} {...access} onEvent={id => { setPlaying(false); onEvent(id); }} />
            </div>
          </section>)}
        </div>}
      </section>
    </div>
  </div>;
}

function UndatedTimeline({ access, onEvent, open, setOpen }: {
  access: Access;
  onEvent: (id: number) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  return <details id="timeline-undated" open={open} className="mt-5 scroll-mt-20 rounded-2xl border border-dashed border-line-strong bg-ground p-4 sm:p-5"
    onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">Înregistrări fără dată verificabilă</summary>
    {open && <UndatedEntries access={access} onEvent={onEvent} />}
  </details>;
}

function UndatedEntries({ access, onEvent }: { access: Access; onEvent: (id: number) => void }) {
  const [page, setPage] = useState(1);
  const { data, failed, retry } = useTimelineRequest<UndatedPage>(apiPath + '/undated?page=' + page);
  return <div className="space-y-4">
    <p className="text-sm text-ink-soft">Înregistrările cu dată lipsă sau neverificată sunt păstrate separat de totalurile anuale.</p>
    {data ? <>
      <p role="status" className="text-sm text-ink-soft">{recordCount(data.total)} · Pagina {page}</p>
      <TimelineEntries entries={data.entries} {...access} onEvent={onEvent} />
    </> : failed ? <LoadError message="Înregistrările fără dată nu au putut fi încărcate." retry={retry} />
      : <p role="status">Se încarcă pagina {page}…</p>}
    {(page > 1 || (data && data.total > data.pageSize)) && <nav aria-label="Paginile înregistrărilor fără dată" className="flex flex-wrap gap-2">
      <button type="button" className={buttonClass} disabled={page === 1} onClick={() => setPage(page - 1)}>Pagina anterioară</button>
      <button type="button" className={buttonClass} disabled={!data || page * data.pageSize >= data.total}
        onClick={() => setPage(page + 1)}>Pagina următoare</button>
    </nav>}
  </div>;
}
