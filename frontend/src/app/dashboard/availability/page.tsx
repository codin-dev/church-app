'use client';

import { useEffect, useState } from 'react';
import { CalendarOff, Check, Plus, Trash2 } from 'lucide-react';
import { availabilityApi, Availability, AddResult, kindLabel } from '@/lib/api/availability';
import { confirmAction } from '@/components/feedback/feedback';

const field = 'block w-full min-w-0 text-base border border-line-strong rounded-xl px-3 min-h-12 bg-white mt-1';
const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' });

export default function AvailabilityPage() {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(new Date());
  const [data, setData] = useState<Availability>();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [range, setRange] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AddResult>();

  const last = range ? end : start;
  const days = 1 + (Date.parse(last) - Date.parse(start)) / 86400000;
  const covered = data?.absences.some(item => item.start <= start && item.end >= last);
  const invalid = !start || !last || start < today || days < 1 || days > 366;
  const period = (from: string, to: string) => dateLabel(from) + (from === to ? '' : ' – ' + dateLabel(to));

  useEffect(() => {
    availabilityApi.list().then(response => setData(response.data))
      .catch(() => setError('Nu am putut încărca indisponibilitățile. Reîncarcă pagina.'))
      .finally(() => setLoading(false));
  }, []);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (busy || invalid || covered) return;
    setBusy(true); setError(''); setResult(undefined);
    try {
      const res = await availabilityApi.add(start, last);
      if (!res.data) throw new Error('Nu am putut salva indisponibilitatea.');
      const saved = res.data;
      setData(prev => prev && ({ ...prev, absences: saved.absences }));
      setResult(saved);
    } catch (e) { setError(e instanceof Error ? e.message : 'Nu am putut salva indisponibilitatea.'); }
    finally { setBusy(false); }
  }

  async function remove(id: number, label: string) {
    if (!await confirmAction('Elimini indisponibilitatea?', label + '. Celelalte indisponibilități rămân valabile.', 'Elimină', true)) return;
    setBusy(true); setError(''); setResult(undefined);
    try {
      await availabilityApi.remove(id);
      setData(prev => prev && ({ ...prev, absences: prev.absences.filter(item => item.id !== id) }));
    } catch { setError('Nu am putut elimina indisponibilitatea.'); }
    finally { setBusy(false); }
  }

  return <div className="max-w-3xl mx-auto space-y-5">
    <div className="flex items-center gap-3">
      <div className="hidden sm:block rounded-2xl bg-brand-50 text-brand-ink p-3"><CalendarOff size={25} aria-hidden="true"/></div>
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink">Indisponibilitățile mele</h1>
        <p className="text-sm text-slate-600 mt-1">Alege zilele în care nu poți participa.</p>
      </div>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 text-red-800 p-4">{error}</p>}
    {loading ? <p role="status" className="p-5">Se încarcă…</p> : data && !data.enabled ?
      <p className="rounded-2xl border border-line bg-white p-5">Indisponibilitățile nu sunt disponibile pentru acest cont.</p> : data && <>
      <form onSubmit={add} className="rounded-2xl bg-white border border-line p-4 sm:p-5 space-y-4 shadow-sm">
        <h2 className="font-semibold text-lg">Adaugă o indisponibilitate</h2>
        <p className="text-sm text-slate-600">Se aplică automat pentru {data.kinds.map(kind => kindLabel[kind].toLowerCase()).join(' și pentru ')}, pe întreaga zi.
          Responsabilul desemnat este anunțat doar dacă ești deja programat.</p>
        <fieldset disabled={busy} className="space-y-4 min-w-0" onChange={() => { setResult(undefined); setError(''); }}>
          <div className="grid grid-cols-2 gap-2">
            {[[false,'O singură zi'],[true,'Mai multe zile']].map(([value,label]) =>
              <button key={String(value)} type="button" aria-pressed={range === value}
                className={'rounded-xl border min-h-12 px-2 text-sm font-medium ' + (range === value ? 'choice-solid' : 'border-line-strong')}
                onClick={() => { setRange(Boolean(value)); setResult(undefined); setError(''); }}>{label}</button>)}
          </div>
          <div className={'grid gap-3 ' + (range ? 'sm:grid-cols-2' : '')}>
            <label className="text-sm font-medium min-w-0">{range ? 'De la' : 'Data'}
              <input type="date" min={today} required className={field} value={start}
                onChange={e => { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value); }}/>
            </label>
            {range && <label className="text-sm font-medium min-w-0">Până la (inclusiv)
              <input type="date" min={start || today} required className={field} value={end} onChange={e => setEnd(e.target.value)}/>
            </label>}
          </div>
          <p aria-live="polite" className="text-sm text-slate-700">
            {days > 366 ? 'Alege cel mult 366 de zile.' : invalid ? 'Verifică datele alese.' :
              covered && !result ? 'Perioada este deja înregistrată.' :
              period(start, last) + (days > 1 ? ' · ' + days + ' zile' : '')}
          </p>
          <button type="submit" disabled={invalid || covered}
            className="w-full sm:w-auto flex justify-center items-center gap-2 bg-brand text-white hover:bg-brand-deep rounded-xl px-5 min-h-12 font-semibold disabled:opacity-50">
            {covered ? <Check size={18}/> : <Plus size={18}/>}{busy ? 'Se salvează…' : covered ? 'Înregistrată' : 'Salvează'}
          </button>
        </fieldset>
        {result && <div role="status" className="rounded-xl bg-emerald-50 text-emerald-900 p-3 text-sm space-y-2">
          <p>Indisponibilitatea a fost salvată.</p>
          {result.hasConflicts && <p>Se suprapune cu o programare existentă. Programarea nu a fost modificată automat.</p>}
          {result.withoutCoordinator.length > 0 && <p className="text-amber-900">Nu există un responsabil desemnat pentru {result.withoutCoordinator.map(k => kindLabel[k].toLowerCase()).join(' și ')}. Anunță-l direct pe cel care face programările.</p>}
        </div>}
      </form>
      <section className="rounded-2xl bg-white border border-line p-5 shadow-sm">
        <h2 className="font-semibold text-lg mb-4">Perioade înregistrate</h2>
        {!data.absences.length ? <p className="text-sm text-slate-600">Nu ai înregistrat nicio indisponibilitate.</p> :
          <ul className="divide-y divide-line">
            {data.absences.map(item => <li key={item.id} className="flex justify-between gap-3 items-center py-3">
              <span className="font-medium text-sm">{period(item.start, item.end)}</span>
              <button disabled={busy} type="button" aria-label={'Elimină indisponibilitatea din ' + period(item.start, item.end)}
                onClick={() => remove(item.id, period(item.start, item.end))} className="flex shrink-0 min-w-11 justify-center gap-2 items-center text-red-700 min-h-11 px-2 rounded-xl hover:bg-red-50">
                <Trash2 size={17}/> <span className="hidden sm:inline">Elimină</span>
              </button>
            </li>)}
          </ul>}
      </section>
    </>}
  </div>;
}
