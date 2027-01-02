'use client';

import { useState } from 'react';
import { Moon, Sun, AlertCircle, CheckCircle2, Music2 } from 'lucide-react';
import TeamStats from './TeamStats';
import { singingStats, roles } from '@/lib/singingStats';
import TeamPlanSummary from './TeamPlanSummary';
import type { TeamPlan, TeamView } from '@/lib/api/singing';
import { formatServiceLabel } from '@/lib/serviceLabel';

const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('ro-RO', {
  weekday: 'long', day: 'numeric', month: 'long',
});
type Props = { plan?: TeamPlan; preview?: boolean; view: TeamView; onChange?: (view: TeamView) => void };

export default function TeamReview({ view, onChange, plan, preview = false }: Props) {
  const [stats, setStats] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const names = new Map(view.people.map(p => [p.id, p.name]));
  const rows = singingStats(view);
  const counts = new Map(rows.map(row => [row.id, row.total]));
  const issues = view.teams.map(t => t.seats.filter(s => !s.member || !s.candidates.includes(s.member)).length);
  const missing = issues.filter(Boolean).length;
  const count = (id: number) => counts.get(id) ?? 0;
  function change(i: number, j: number, member: number | null) {
    const person = view.people.find(p => p.id === member);
    const seat = view.teams[i].seats[j];
    const role = seat.role === 'lead' || seat.role === 'backup' ? seat.role :
      person?.lead ? 'organLead' : person?.backup ? 'organBackup' : 'organ';
    onChange?.({ ...view, teams: view.teams.map((team, idx) => idx !== i ? team : {
      ...team, seats: team.seats.map((item, k) => k === j ? { ...item, member, role } : item),
    }) });
  }

  return <div>
    {plan && <TeamPlanSummary plan={plan} people={view.people} preview={preview}/>}
    <div className="flex items-center gap-1 mb-4 border-b border-slate-200">
      {['Programare', 'Statistici'].map((label, index) => {
        const active = stats === (index === 1);
        return <button key={label} aria-pressed={active} onClick={() => setStats(index === 1)}
          className={'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ' +
            (active ? 'border-brand text-brand-ink' : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300')}>
          {label}
        </button>;
      })}
    </div>
    {stats ? <TeamStats rows={rows} view={view}/> : <div className="space-y-4 min-w-0">
      <div aria-live="polite" className={'flex items-center gap-2 flex-wrap text-sm rounded-xl p-3 ' +
        (missing ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-900')}>
        {missing ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
        <strong>{view.teams.length - missing} din {view.teams.length} echipe complete</strong>
        {!!missing && <button className="ml-auto underline min-h-8" onClick={() => setOnlyMissing(!onlyMissing)}>
          {onlyMissing ? 'Arată toate echipele' : 'Doar cele de verificat (' + missing + ')'}</button>}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
      {view.teams.map((team, i) => {
        if (missing && onlyMissing && !issues[i]) return null;
        const service = formatServiceLabel(team.service);
        const title = dateLabel(team.date);
        const assigned = new Set(team.seats.map(s => s.member));
        return <section key={team.date + team.service} className="bg-white border border-line rounded-2xl overflow-hidden shadow-sm">
          <header className="flex items-center justify-between gap-2 flex-wrap border-b border-line px-4 py-3">
            <h3 className="first-letter:uppercase font-semibold text-ink">{title}</h3>
            <span className="inline-flex items-center gap-2 text-sm text-brand-ink">
              {team.service === 'Seara' ? <Moon size={16}/> : <Sun size={16}/>}{service}</span>
          </header>
          {!!team.unavailable?.length && <p className="px-4 pt-3 text-xs text-amber-900">
            Indisponibili: {team.unavailable.map(id => names.get(id)).filter(Boolean).join(', ')}
          </p>}
          <div className="grid sm:grid-cols-2 gap-3 p-4">
            {team.seats.map(({ role, member, candidates, reason, primary }, j) => {
              const available = candidates.filter(id => id === member || !assigned.has(id));
              const unavailable = member && !candidates.includes(member);
              const issue = unavailable ? 'Nu mai este disponibil pentru acest rol.' : member ? '' :
                available.length ? 'Alege o persoană pentru acest loc.' :
                candidates.length ? 'Toți cei eligibili sunt deja în echipă.' : reason ?? 'Nicio persoană disponibilă pentru acest rol.';
              const accompaniment = role !== 'lead' && role !== 'backup';
              return <label key={j} className={accompaniment
                ? 'block min-w-0 rounded-xl bg-brand-50 p-3 sm:col-span-2'
                : 'block min-w-0'}>
                <span className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    {accompaniment && <Music2 size={14} className="shrink-0 text-brand-ink" aria-hidden="true"/>}
                    {roles[role]}
                  </span>
                  {primary && member && <span className="rounded-full border border-line bg-white px-2 py-0.5 text-xs font-medium text-brand-ink">
                    {primary === member ? 'Titular' : 'Înlocuitor'}
                  </span>}
                </span>
                {onChange ? <select aria-label={title + ', ' + service + ', ' + roles[role] + ' ' + (j + 1)}
                  value={member ?? ''} onChange={e => change(i, j, Number(e.target.value) || null)}
                  className={'w-full text-sm p-2 min-h-11 rounded-xl border ' + (issue ? 'border-amber-400 bg-amber-50' : 'border-line-strong bg-white')}>
                  <option value="">Loc liber</option>
                  {unavailable && <option disabled value={member}>{names.get(member)}</option>}
                  {available.sort((a, b) => count(a) - count(b)).map(id =>
                    <option key={id} value={id}>{names.get(id)} · {count(id)}</option>)}
                </select> : <strong className="text-sm">{member ? names.get(member) : 'Loc liber'}</strong>}
                {primary && member && primary !== member && !candidates.includes(primary) && names.has(primary) &&
                  <span className="mt-1 block text-xs text-slate-600">Indisponibil · {names.get(primary)}</span>}
                {issue && <span className="block text-xs text-amber-900 mt-1">{issue}</span>}
              </label>;
            })}
          </div>
        </section>;
      })}
      </div>
    </div>}
  </div>;
}
