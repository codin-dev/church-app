'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, List, Plus, Smartphone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { agendaApi, type AgendaEvent, type AgendaPerson } from '@/lib/api/agenda';
import ListPageHeader, { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import AgendaList from '@/components/agenda/AgendaList';
import AgendaMonth from '@/components/agenda/AgendaMonth';
import AgendaEventSheet from '@/components/agenda/AgendaEventSheet';
import PhoneCalendarSheet from '@/components/agenda/PhoneCalendarSheet';
import { addDays, toIso, todayIso } from '@/components/agenda/agendaDisplay';
import { useLeaderWords } from '@/hooks/useLeaderWords';

type View = 'list' | 'month';
const VIEW_KEY = 'agendaView';
/** The list loads a little of the past (shown on request) and a year ahead */
const PAST_DAYS = 60;
const FUTURE_DAYS = 365;

function readView(): View {
  try { return localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'list'; } catch { return 'list'; }
}

export default function AgendaPage() {
  const leader = useLeaderWords();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_agenda');
  const today = todayIso();

  const [view, setView] = useState<View>('list');
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showPast, setShowPast] = useState(false);
  const [month, setMonth] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() }));
  const [selectedDay, setSelectedDay] = useState(today);
  const [people, setPeople] = useState<AgendaPerson[]>([]);
  const [sheet, setSheet] = useState<{ event: AgendaEvent | null; date: string } | null>(null);
  const [phoneSheet, setPhoneSheet] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => { setView(readView()); }, []);

  const load = useCallback(async () => {
    const from = view === 'list' ? addDays(today, -PAST_DAYS) : toIso(new Date(month.year, month.month, 1));
    const to = view === 'list' ? addDays(today, FUTURE_DAYS) : toIso(new Date(month.year, month.month + 1, 0));
    setLoadError('');
    try {
      const response = await agendaApi.list(from, to);
      setEvents(response.data ?? []);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Agenda nu a putut fi încărcată');
    } finally {
      setLoading(false);
    }
  }, [view, month, today]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (canManage) agendaApi.people().then(r => setPeople(r.data ?? [])).catch(() => setPeople([]));
  }, [canManage]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const changeView = (next: View) => {
    setView(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* the choice is only a convenience */ }
  };

  const openNew = () => setSheet({ event: null, date: view === 'month' && selectedDay >= today ? selectedDay : today });

  const changed = (message: string) => {
    setSheet(null);
    setToast(message);
    void load();
  };

  const upcoming = events.filter(event => event.eventDate >= today);
  const past = events.filter(event => event.eventDate < today).reverse();

  const toggle = (value: View, label: string, Icon: typeof List) => (
    <button type="button" onClick={() => changeView(value)} aria-pressed={view === value}
      className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-base font-medium transition ${
        view === value ? 'bg-surface text-ink shadow-sm' : 'text-ink-soft'}`}>
      <Icon className="h-5 w-5" aria-hidden /> {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-2xl pb-28 sm:pb-8">
      <ListPageHeader
        title={`Agenda ${leader.ofThePlural}`}
        subtitle={`Ce urmează. Când adăugați ceva, ceilalți ${leader.pluralLower} sunt anunțați pe telefon.`}
        actions={(
          <>
            <button type="button" onClick={() => setPhoneSheet(true)} className={secondaryButtonClass}>
              <Smartphone className="h-5 w-5" aria-hidden /> În telefon
            </button>
            {canManage && (
              <button type="button" onClick={openNew} className={`${primaryButtonClass} hidden sm:flex`}>
                <Plus className="h-5 w-5" aria-hidden /> Adaugă
              </button>
            )}
          </>
        )}
      />

      <div className="mb-5 flex rounded-xl bg-slate-100 p-1">
        {toggle('list', 'Listă', List)}
        {toggle('month', 'Lună', CalendarDays)}
      </div>

      {loadError && <p className="mb-4 rounded-xl bg-red-50 p-4 text-base text-red-800" role="alert">{loadError}</p>}

      {loading ? (
        <p className="py-10 text-center text-base text-ink-muted">Se încarcă…</p>
      ) : view === 'month' ? (
        <AgendaMonth year={month.year} month={month.month} events={events} today={today} selectedDay={selectedDay}
          onSelectDay={setSelectedDay} onOpen={event => setSheet({ event, date: event.eventDate })}
          onMonthChange={(year, m) => { setMonth({ year, month: m }); setSelectedDay(toIso(new Date(year, m, 1))); }} />
      ) : (
        <>
          {upcoming.length > 0 ? (
            <AgendaList events={upcoming} today={today} onOpen={event => setSheet({ event, date: event.eventDate })} />
          ) : !loadError && (
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center">
              <CalendarDays className="mx-auto h-10 w-10 text-ink-muted" aria-hidden />
              <p className="mt-3 text-lg text-ink-body">Nu este nimic în agendă.</p>
              {canManage && <p className="mt-1 text-base text-ink-soft">Apăsați „Adaugă” când aflați de un eveniment.</p>}
            </div>
          )}
          {past.length > 0 && (
            <div className="mt-8">
              <button type="button" onClick={() => setShowPast(!showPast)} className="min-h-12 text-base font-medium text-brand-ink underline">
                {showPast ? 'Ascunde evenimentele trecute' : `Arată evenimentele trecute (${past.length})`}
              </button>
              {showPast && (
                <div className="mt-3 opacity-80">
                  <AgendaList events={past} today={today} onOpen={event => setSheet({ event, date: event.eventDate })} headings={false} />
                </div>
              )}
            </div>
          )}
        </>
      )}

      {canManage && (
        <button type="button" onClick={openNew}
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 flex h-16 items-center gap-2 rounded-full bg-brand px-6 text-lg font-semibold text-white shadow-navy active:bg-brand-deep sm:hidden">
          <Plus className="h-7 w-7" aria-hidden /> Adaugă
        </button>
      )}

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-2xl bg-slate-900 px-5 py-4 text-base text-white shadow-navy sm:bottom-8">
          {toast}
        </div>
      )}

      {sheet && (
        <AgendaEventSheet event={sheet.event} initialDate={sheet.date} canManage={canManage} people={people}
          onClose={() => setSheet(null)} onChanged={changed} />
      )}
      {phoneSheet && <PhoneCalendarSheet onClose={() => setPhoneSheet(false)} />}
    </div>
  );
}
