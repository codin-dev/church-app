'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, ArrowRight, RotateCw } from 'lucide-react';
import { singingApi, Singer, SingingSchedule, TeamPlan, TeamView } from '@/lib/api/singing';
import { formatDateISO } from '@/lib/dateUtils';
import { formatServiceLabel } from '@/lib/serviceLabel';
import { confirmAction } from '@/components/feedback/feedback';
import TeamReview from '../TeamReview';
import Exceptions from './components/Exceptions';
import TeamComposition from './components/TeamComposition';
import SingerSelection from './components/SingerSelection';

const primary = 'bg-brand hover:bg-brand-deep text-white px-5 min-h-12 rounded-xl font-semibold text-sm inline-flex items-center gap-2 justify-center disabled:opacity-50';
const field = 'mt-1 block w-full min-w-0 border border-line-strong rounded-xl px-3 min-h-11 bg-white text-sm font-normal';
const weekdays = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];

function initialPlan(): TeamPlan {
  const now = new Date();
  return {
    start: formatDateISO(new Date(now.getFullYear(), now.getMonth(), 1)),
    end: formatDateISO(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    days: [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }],
    lead: 2, backup: 2, organ: true, exceptions: [],
  };
}

type Props = { draft?: undefined } | {
  draft: SingingSchedule;
  onCancel: () => void;
  onSaved: () => Promise<void>;
};

export default function TeamGenerator(props: Props) {
  const { draft } = props;
  const router = useRouter();
  const [plan, setPlan] = useState(() => draft?.config.teamPlan ?? initialPlan());
  const [title, setTitle] = useState(draft?.title ?? '');
  const [singers, setSingers] = useState<Singer[]>([]);
  const selectedIds = plan.singerIds && new Set(plan.singerIds);
  const selectedSingers = selectedIds ? singers.filter(singer => selectedIds.has(singer.member_id)) : singers;
  const [withPrimary, setWithPrimary] = useState(!!(plan.organ && plan.primaryOrganistId));
  const [view, setView] = useState<TeamView>();
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const patch = (change: Partial<TeamPlan>) => setPlan(p => ({ ...p, ...change }));
  const suggested = plan.start ? 'Cântări · ' + new Date(plan.start + 'T12:00:00').toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' }) : '';
  const count = plan.lead + plan.backup + Number(plan.organ);

  useEffect(() => {
    singingApi.singers().then(({ data = [] }) => {
      setSingers(data);
      const saved = draft?.config.teamPlan;
      const primary = saved?.primaryOrganistId;
      if (primary && (!data.some(singer => singer.member_id === primary && singer.organ) ||
        saved?.singerIds && !saved.singerIds.includes(primary))) {
        setWithPrimary(false);
        setPlan(current => ({ ...current, primaryOrganistId: undefined }));
      }
    }).catch(() => setError('Lista cântăreților nu a putut fi încărcată.')).finally(() => setBusy(false));
  }, [draft]);

  function selectSingers(singerIds?: number[]) {
    const primary = plan.primaryOrganistId;
    if (primary && singerIds && !singerIds.includes(primary)) {
      setWithPrimary(false);
      patch({ singerIds, primaryOrganistId: undefined });
    } else {
      if (withPrimary && !singers.some(singer => singer.organ && (!singerIds || singerIds.includes(singer.member_id)))) {
        setWithPrimary(false);
      }
      patch({ singerIds });
    }
  }

  function toggle(dayOfWeek: number, label: string) {
    const current = plan.days.find(d => d.dayOfWeek === dayOfWeek)?.services ?? [];
    const services = current.includes(label) ? current.filter(s => s !== label) : [...current, label].sort();
    const days = plan.days.filter(d => d.dayOfWeek !== dayOfWeek);
    if (services.length) days.push({ dayOfWeek, services });
    patch({ days });
  }

  async function discardEdits() {
    return !edited || await confirmAction('Renunți la modificările manuale?', 'Va trebui să generezi echipele din nou.', 'Continuă', true);
  }

  async function submit(save: boolean) {
    if (!save && !await discardEdits()) return;
    setBusy(true);
    setError('');
    try {
      if (save && view) {
        if (props.draft) {
          await singingApi.regenerate(props.draft, title.trim() || suggested, plan, view);
          await props.onSaved();
          return;
        }
        const { data } = await singingApi.save(title.trim() || suggested, plan, view);
        if (data) router.replace('/dashboard/cantari/programari/' + data.id);
        return;
      }
      const { data } = await singingApi.preview(plan);
      setEdited(false);
      setView(data);
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operația nu a reușit. Încearcă din nou.');
    } finally { setBusy(false); }
  }

  const services = (day: number) => <div className="flex flex-wrap gap-2">
    {['Dimineata', 'Seara'].map(label => {
      const active = plan.days.some(d => d.dayOfWeek === day && d.services.includes(label));
      return <button key={label} aria-pressed={active} onClick={() => toggle(day, label)}
        className={'min-h-11 text-sm border rounded-xl px-4 font-medium ' + (active ? 'choice-solid' : 'border-line-strong')}>
        {active && '✓ '}{formatServiceLabel(label)}
      </button>;
    })}
  </div>;

  return <main className="max-w-6xl mx-auto space-y-5 text-ink">
    <button className="text-sm text-slate-600" disabled={busy} onClick={async () => {
      if (view) {
        if (!await discardEdits()) return;
        setEdited(false);
        setView(undefined);
        setError('');
      }
      else if (props.draft) props.onCancel();
      else router.push('/dashboard/cantari/programari');
    }}>← {view ? 'Modifică perioada sau echipa' : draft ? 'Renunță și revino la ciornă' : 'Înapoi la programări'}</button>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-xs font-bold tracking-widest text-brand-ink uppercase">Cântări · Pasul {view ? 2 : 1} din 2</p>
        <h1 className="font-display text-3xl font-semibold mt-1">{view ? 'Verifică echipele' : draft ? 'Regenerează ciorna' : 'Programare nouă'}</h1>
        <p className="text-sm text-slate-600 mt-1">{view
          ? 'Schimbă un nume pentru a ajusta echipa. Cifra de lângă nume arată totalul participărilor.'
          : 'Alege serviciile și câte persoane vrei pentru fiecare rol.'}</p>
      </div>
      {view && <div className="flex flex-wrap items-center gap-4">
        <button className="flex items-center gap-2 text-sm text-brand-ink font-semibold" disabled={busy} onClick={() => submit(false)}>
          <RotateCw size={16}/> Regenerează
        </button>
        <button className={primary} disabled={busy} onClick={() => submit(true)}>{draft ? 'Înlocuiește ciorna' : 'Salvează ciorna'}</button>
      </div>}
    </div>
    {draft && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-ink">
      Poți genera mai multe variante. Echipele și modificările manuale din ciorna salvată se înlocuiesc doar când apeși „Înlocuiește ciorna”.
    </p>}
    {error && <p role="alert" className="text-red-800 bg-red-50 p-3 rounded-xl">{error}</p>}
    {view ? <TeamReview plan={plan} preview view={view} onChange={busy ? undefined : next => { setEdited(true); setView(next); }}/> :
      <fieldset disabled={busy} className="space-y-4 min-w-0">
        <div className="grid items-start lg:grid-cols-2 gap-5">
          <div className="min-w-0 space-y-4">
            <section className="bg-white rounded-2xl border border-line shadow-sm p-5 space-y-5 min-w-0">
              <h2 className="flex gap-2 items-center text-lg font-semibold"><CalendarDays className="text-brand-ink" size={20}/>Perioada și serviciile</h2>
              <div className="grid sm:grid-cols-2 gap-3 text-sm font-medium">
                <label className="min-w-0">De la<input type="date" className={field} value={plan.start} onChange={e => {
                  const start = e.target.value;
                  const [y, m] = start.split('-').map(Number);
                  patch({ start, end: start ? formatDateISO(new Date(y, m, 0)) : '' });
                }}/></label>
                <label className="min-w-0">Până la<input type="date" className={field} min={plan.start} value={plan.end} onChange={e => patch({ end: e.target.value })}/></label>
              </div>
              <label className="block text-sm font-medium">Titlul programării<input value={title} onChange={e => setTitle(e.target.value)}
                placeholder={suggested} className={field} maxLength={255}/></label>
              <div><h3 className="text-sm font-medium mb-2">Duminică</h3>{services(0)}</div>
              <details><summary className="cursor-pointer text-sm text-brand-ink font-medium">Alte zile ale săptămânii</summary>
                {weekdays.slice(1).map((day, i) => <div key={day} className="mt-3 text-sm flex flex-wrap items-center justify-between gap-2">{day}{services(i + 1)}</div>)}
              </details>
            </section>
            {singers.length > 0 && <SingerSelection singers={singers} selectedIds={plan.singerIds} onChange={selectSingers}/>}
            <Exceptions plan={plan} singers={singers} selectedSingers={selectedSingers} change={patch}/>
          </div>
          <TeamComposition plan={plan} singers={selectedSingers} withPrimary={withPrimary}
            onChange={patch} onModeChange={value => {
              setWithPrimary(value);
              if (!value) patch({ primaryOrganistId: undefined });
            }}/>
        </div>
        <div className="flex flex-wrap items-center gap-4 justify-between">
          <p className="text-sm text-slate-600">{!busy && !singers.length
            ? 'Adaugă persoane din „Gestionează cântăreții” pe pagina de programări.'
            : null}</p>
          <button className={primary} disabled={!selectedSingers.length || !count || !plan.days.length || !plan.start || !plan.end ||
            (plan.organ && withPrimary && !selectedSingers.some(s => s.organ && s.member_id === plan.primaryOrganistId))}
            onClick={() => submit(false)}>{busy ? 'Se încarcă…' : 'Generează echipele'} <ArrowRight size={17}/></button>
        </div>
      </fieldset>}
  </main>;
}
