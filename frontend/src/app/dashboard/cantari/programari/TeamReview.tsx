'use client';

import { useState } from 'react';
import { Moon, Sun, AlertCircle, CheckCircle2 } from 'lucide-react';
import TeamStats from './TeamStats';
import { singingStats, roles } from '@/lib/singingStats';
import type { TeamView } from '@/lib/api/singing';
import { formatServiceLabel } from '@/lib/serviceLabel';

const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('ro-RO', {
  weekday: 'long', day: 'numeric', month: 'long',
});
type Props = { view: TeamView; onChange?: (view: TeamView) => void };

export default function TeamReview({ view, onChange }: Props) {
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
          <div className="grid sm:grid-cols-2 gap-3 p-4">
            {team.seats.map(({ role, member, candidates, reason, primary }, j) => {
              const available = candidates.filter(id => id === member || !assigned.has(id));
              const unavailable = member && !candidates.includes(member);
              const issue = unavailable ? 'Nu mai este disponibil pentru acest rol.' : member ? '' :
                available.length ? 'Alege o persoană pentru acest loc.' :
                candidates.length ? 'Toți cei eligibili sunt deja în echipă.' : reason ?? 'Nicio persoană disponibilă pentru acest rol.';
              return <label key={j} className="block min-w-0">
                <span className="block text-xs font-medium text-slate-600 mb-1">{roles[role]}
                  {primary && member && (primary === member ? ' · titular' : ' · înlocuitor')}
                </span>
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
    </div>}
  </div>;
}
