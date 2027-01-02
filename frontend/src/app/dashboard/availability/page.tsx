'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarOff, Trash2, TriangleAlert } from 'lucide-react';
import { availabilityApi, kindLabel, type Availability, type Absence } from '@/lib/api/availability';
import { mySchedulesApi } from '@/lib/api/mySchedules';
import type { MyScheduleEntry } from '@/lib/mySchedules';
import { duration, previewPeriod, periodLabel, selectDay, type Selection } from '@/lib/personalCalendar';
import { confirmAction } from '@/components/feedback/feedback';
import MonthCalendar from './MonthCalendar';
import Assignments from './Assignments';

const panel = 'rounded-2xl bg-white border border-line p-4 sm:p-5 shadow-sm min-w-0';
const title = 'font-semibold text-lg text-ink';
const churchDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' });

export default function PersonalCalendarPage() {
  const today = churchDate.format(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selection, setSelection] = useState<Selection | null>(null);
  const [data, setData] = useState<Availability>();
  const [entries, setEntries] = useState<MyScheduleEntry[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<number>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const calendar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    Promise.all([availabilityApi.list(), mySchedulesApi.list(), mySchedulesApi.history()])
      .then(([response, upcoming, history]) => {
        if (!active) return;
        if (!response.data) throw new Error();
        setEntries([...history.past.slice().reverse(), ...upcoming]);
        setData(response.data);
      })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  function choose(value: Selection | null) {
    setSelection(value);
    setRemoveError(undefined);
    setError('');
    setMessage('');
  }

  async function save() {
    if (!selection || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data: result } = await availabilityApi.add(selection.start, selection.end);
      if (!result) throw new Error('Nu am putut salva indisponibilitatea.');
      setData(prev => prev && ({ ...prev, absences: result.absences }));
      setSelection(null);
      const missing = result.withoutCoordinator.map(kind => kindLabel[kind].toLowerCase()).join(' și ');
      setMessage('Indisponibilitate salvată pentru ' + periodLabel(selection) + '.' +
        (result.hasConflicts ? ' Programările existente au rămas neschimbate.' : '') +
        (missing ? ' Nu există un responsabil desemnat pentru ' + missing + '. Anunță direct persoana care face programările.' : ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut salva indisponibilitatea.');
    } finally { setBusy(false); }
  }

  async function remove(item: Absence) {
    if (busy || !await confirmAction('Elimini indisponibilitatea?', periodLabel(item) +
      '. Celelalte indisponibilități rămân valabile.', 'Elimină', true)) return;
    setBusy(true);
    setError('');
    setRemoveError(undefined);
    try {
      await availabilityApi.remove(item.id);
      setData(prev => prev && ({ ...prev, absences: prev.absences.filter(a => a.id !== item.id) }));
      choose(null);
      setMessage('Indisponibilitate eliminată pentru ' + periodLabel(item) + '.');
      calendar.current?.scrollIntoView({ block: 'end' });
    } catch { setRemoveError(item.id); }
    finally { setBusy(false); }
  }

  const upcoming = entries.filter(e => e.date >= today);
  const { selected, newConflict, covered } = selection
    ? previewPeriod(selection, entries, data?.absences ?? [])
    : { selected: [], newConflict: false, covered: undefined };
  const past = selection && selection.start < today;
  const editing = selection && !selection.complete && !past;
  const tooLong = selection && duration(selection) > 366;
  const hint = editing && selection ? periodLabel(selection) + ' · Alege încă o zi pentru un interval.' :
    selection && !past ? 'Verifică perioada sau apasă pe o zi pentru o nouă selecție.' :
    'Apasă pe o zi pentru detalii sau pe două zile pentru un interval.';

  return <div className="mx-auto max-w-5xl space-y-4">
    <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink">Calendarul meu</h1>
    {loadFailed ? <div role="alert" className={panel}>Nu am putut încărca programările și indisponibilitățile.
      <button className="underline min-h-11 ml-2" onClick={() => { setLoadFailed(false); setAttempt(n => n + 1); }}>Reîncearcă</button>
    </div> : !data ? <p role="status">Se încarcă…</p> : !data.enabled ?
      <p className={panel}>Calendarul nu este disponibil pentru acest cont.</p> :
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div ref={calendar} className="scroll-mt-24">
          <p className="text-sm text-slate-600 mb-3 min-h-10 sm:min-h-5">{hint}</p>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
            <MonthCalendar month={month} today={today} entries={entries} availability={data} selection={selection}
              changeMonth={next => { setMonth(next); if (!editing) choose(null); }}
              reset={() => { setMonth(today.slice(0, 7)); choose(null); }}
              select={day => choose(selectDay(selection, day, today))}/>
            <section aria-label="Detaliile selecției" aria-live="polite" className={panel + ' space-y-3'}>
              {message && <p role="status" className="rounded-xl bg-emerald-50 text-emerald-900 p-3 text-sm">{message}</p>}
              {error && <p role="alert" className="text-red-800">{error}</p>}
              {!selection ? <>
                <h2 className={title}>Adaugă o indisponibilitate</h2>
                <p className="text-sm text-slate-600">Zilele alese se aplică pentru {data.kinds.map(k => kindLabel[k].toLowerCase()).join(' și pentru ')}, la toate serviciile.</p>
              </> : <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold">{periodLabel(selection)}
                    {duration(selection) > 1 && <span className="block text-sm font-normal text-slate-600">{duration(selection)} zile</span>}
                  </h2>
                  <button className="min-h-11 text-sm underline shrink-0" onClick={() => choose(null)}>Anulează</button>
                </div>
                {selected.length ? <div className={past ? '' : 'rounded-xl bg-amber-50 p-3 text-amber-950'}>
                  {!past && <p className="flex gap-2 items-center text-sm font-semibold">
                    <TriangleAlert size={17}/>{selected.length === 1 ? 'Ai o programare' : 'Ai ' + selected.length + ' programări'}
                  </p>}
                  <Assignments entries={selected} absences={data.absences} showDate={selection.start !== selection.end}/>
                  {!past && newConflict && <p className="text-sm">Responsabilii desemnați vor fi anunțați. Programările rămân neschimbate.</p>}
                </div> : <p className="text-sm text-slate-600">Nu ai programări publicate în această perioadă.</p>}
                {past ? <p className="text-sm">Poți declara indisponibilități începând de azi.</p> :
                  covered ? <div className="text-sm text-rose-800">
                    {removeError === covered.id && <p role="alert">Nu am putut elimina indisponibilitatea.</p>}
                    <p>Indisponibilitate înregistrată pentru {periodLabel(covered)}.</p>
                    <button className="min-h-11 underline" onClick={() => remove(covered)}>Elimină întreaga perioadă</button>
                  </div> : tooLong ? <p role="alert">Alege cel mult 366 de zile.</p> :
                  <button className="w-full flex items-center justify-center gap-2 rounded-xl bg-brand text-white px-3 min-h-12 py-2 font-semibold text-sm"
                    onClick={save}><CalendarOff size={17}/>{busy ? 'Se salvează…' : 'Marchează ca indisponibil'}</button>}
              </>}
            </section>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 items-start">
          <section className={panel}>
            <h2 className={title}>Programările mele</h2>
            {upcoming.length ? <Assignments entries={upcoming} absences={data.absences} onSelect={day => {
              setMonth(day.slice(0, 7));
              choose({ start: day, end: day, complete: true });
              calendar.current?.scrollIntoView({ block: 'start' });
            }}/> : <p className="mt-2 text-sm text-slate-600">Nu ai programări viitoare publicate.</p>}
          </section>
          <section className={panel}>
            <h2 className={title}>Indisponibilitățile mele</h2>
            {!data.absences.length ? <p className="mt-2 text-sm text-slate-600">Nu ai înregistrat nicio indisponibilitate.</p> :
              <ul className="divide-y divide-line">
                {data.absences.map(item => <li key={item.id} className="flex justify-between gap-2 items-center py-2">
                  <span className="font-medium text-sm">{periodLabel(item)}
                    {removeError === item.id && <span role="alert" className="block text-red-800">Nu am putut elimina indisponibilitatea.</span>}
                  </span>
                  <button aria-label={'Elimină indisponibilitatea din ' + periodLabel(item)}
                    onClick={() => remove(item)} className="flex shrink-0 min-w-11 justify-center gap-2 items-center text-red-700 min-h-11 rounded-xl hover:bg-red-50">
                    <Trash2 size={17}/> <span className="hidden sm:inline">Elimină</span>
                  </button>
                </li>)}
              </ul>}
          </section>
        </div>
      </fieldset>}
  </div>;
}
