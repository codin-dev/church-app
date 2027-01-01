'use client';

import { useState } from 'react';
import { Moon, Sun, ChevronDown, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { TeamView } from '@/lib/api/singing';
import { formatServiceLabel } from '@/lib/serviceLabel';

const roles = { lead: 'Voce principală', backup: 'Voce de fundal', organ: 'Orgă', organLead: 'Orgă și voce principală' };
const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('ro-RO', {
  weekday: 'long', day: 'numeric', month: 'long',
});
type Props = { view: TeamView; onChange?: (view: TeamView) => void };

export default function TeamReview({ view, onChange }: Props) {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const names = new Map(view.people.map(p => [p.id, p.name]));
  const dates = new Map<number, string[]>();
  const issues = view.teams.map(t => t.seats.filter(s => !s.member || !s.candidates.includes(s.member)).length);
  const missing = issues.filter(Boolean).length;
  for (const team of view.teams) {
    for (const { member } of team.seats) {
      if (!member) continue;
      if (!dates.has(member)) dates.set(member, []);
      dates.get(member)!.push(dateLabel(team.date) + ' · ' + formatServiceLabel(team.service));
    }
  }
  const count = (id: number) => dates.get(id)?.length ?? 0;
  function change(i: number, j: number, member: number | null) {
    onChange?.({ ...view, teams: view.teams.map((team, idx) => idx !== i ? team : {
      ...team, seats: team.seats.map((seat, k) => k === j ? { ...seat, member } : seat),
    }) });
  }

  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_17rem] items-start">
    <aside className="xl:col-start-2 xl:row-start-1 xl:sticky xl:top-4 bg-white border border-line rounded-2xl p-4">
      <h2 className="font-semibold text-ink">Participări în perioadă</h2>
      <p className="text-sm text-slate-500 mt-1 mb-3">{dates.size} din {names.size} persoane programate</p>
      <div className="max-h-44 xl:max-h-[62vh] overflow-y-auto divide-y divide-slate-100">
        {[...view.people].sort((a, b) => count(a.id) - count(b.id) || a.name.localeCompare(b.name, 'ro')).map(p =>
          <details key={p.id} className="py-2 text-sm">
            <summary className="flex items-center gap-2 cursor-pointer text-slate-800">
              <ChevronDown size={14} className="text-slate-400" />{p.name}
              <strong className={'ml-auto rounded-lg px-2 py-1 tabular-nums ' + (count(p.id) ? 'bg-slate-100' : 'bg-amber-100 text-amber-900')}>{count(p.id)}</strong>
            </summary>
            <ul className="text-xs text-slate-600 pl-5 leading-6">
              {dates.get(p.id)?.map(d => <li key={d}>{d}</li>) ?? <li>Fără participări</li>}
            </ul>
          </details>)}
      </div>
    </aside>
    <div className="space-y-4 min-w-0">
      <div aria-live="polite" className={'flex items-center gap-2 flex-wrap text-sm rounded-xl p-3 ' +
        (missing ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-900')}>
        {missing ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
        <strong>{view.teams.length - missing} din {view.teams.length} echipe complete</strong>
        {!!missing && <button className="ml-auto underline min-h-8" onClick={() => setOnlyMissing(!onlyMissing)}>
          {onlyMissing ? 'Arată toate echipele' : 'Doar cele de verificat (' + missing + ')'}</button>}
      </div>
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
          <div className="grid sm:grid-cols-2 gap-3 p-4">
            {team.seats.map(({ role, member, candidates, reason }, j) => {
              const available = candidates.filter(id => id === member || !assigned.has(id));
              const unavailable = member && !candidates.includes(member);
              const issue = unavailable ? 'Nu mai este disponibil pentru acest rol.' : member ? '' :
                available.length ? 'Alege o persoană pentru acest loc.' :
                candidates.length ? 'Toți cei eligibili sunt deja în echipă.' : reason ?? 'Nicio persoană disponibilă pentru acest rol.';
              return <label key={j} className="block min-w-0">
                <span className="block text-xs font-medium text-slate-600 mb-1">{roles[role]}</span>
                {onChange ? <select aria-label={title + ', ' + service + ', ' + roles[role] + ' ' + (j + 1)}
                  value={member ?? ''} onChange={e => change(i, j, Number(e.target.value) || null)}
                  className={'w-full text-sm p-2 min-h-11 rounded-xl border ' + (issue ? 'border-amber-400 bg-amber-50' : 'border-line-strong bg-white')}>
                  <option value="">Loc liber</option>
                  {unavailable && <option disabled value={member}>{names.get(member)}</option>}
                  {available.sort((a, b) => count(a) - count(b)).map(id =>
                    <option key={id} value={id}>{names.get(id)} · {count(id)}</option>)}
                </select> : <strong className="text-sm">{member ? names.get(member) : 'Loc liber'}</strong>}
                {issue && <span className="block text-xs text-amber-900 mt-1">{issue}</span>}
              </label>;
            })}
          </div>
        </section>;
      })}
    </div>
  </div>;
}
