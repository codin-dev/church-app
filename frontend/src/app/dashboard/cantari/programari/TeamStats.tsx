import { Fragment, useState } from 'react';
import { ArrowUpDown, ChevronDown } from 'lucide-react';
import type { TeamView } from '@/lib/api/singing';
import { formatServiceLabel } from '@/lib/serviceLabel';
import { roles, SingingStat } from '@/lib/singingStats';

const columns = {
  name: 'Persoană', lead: 'Voce principală', backup: 'Voce de fundal', organ: 'Acompaniament',
  morning: 'Dimineața', evening: 'Seara', total: 'Total',
};
type Sort = keyof typeof columns;
type Filter = 'all' | 'lead' | 'backup' | 'organ';

function Appearances({ row: r }: { row: SingingStat }) {
  return (
    <ul className="flex flex-wrap gap-2 whitespace-normal text-xs">
      {r.appearances.map(a => <li key={a.date + a.service} className="rounded-lg bg-white border border-line p-2">
        {new Date(a.date + 'T12:00:00').toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })} · {formatServiceLabel(a.service)} · {roles[a.role]}
      </li>)}
      {!r.total && <li>Fără participări în această perioadă.</li>}
    </ul>
  );
}

export default function TeamStats({ rows, view }: { rows: SingingStat[]; view: TeamView }) {
  const [sort, setSort] = useState<Sort>('total');
  const [asc, setAsc] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<number>();
  const seats = view.teams.flatMap(t => t.seats);
  const hasAccompaniment = seats.some(s => s.role !== 'lead' && s.role !== 'backup');
  const roleKeys: Exclude<Filter, 'all'>[] = hasAccompaniment ? ['lead', 'backup', 'organ'] : ['lead', 'backup'];
  const numbers = [...roleKeys, 'morning', 'evening'] as const;
  const headers: Sort[] = ['name', ...numbers, 'total'];
  const primary = seats.find(s => s.primary)?.primary;
  const dual = seats.some(s => s.role === 'organLead' || s.role === 'organBackup');
  const scheduled = rows.filter(r => r.total).length;
  const shown = rows.filter(r => filter === 'all' || r.skills[filter] || r[filter]).sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'ro');
    const diff = sort === 'name' ? byName : a[sort] - b[sort];
    return (asc ? diff : -diff) || byName;
  });

  return <div className="space-y-4">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[
        ['Servicii', view.teams.length], ['Persoane programate', scheduled + ' din ' + rows.length],
        ['Participări', rows.reduce((n, r) => n + r.total, 0)], ['Locuri libere', seats.filter(s => !s.member).length],
      ].map(([label, value]) => <div key={label} className="rounded-2xl border border-line bg-white p-4">
        <p className="text-sm text-slate-600">{label}</p>
        <strong className="block text-2xl text-ink mt-1 tabular-nums">{value}</strong>
      </div>)}
    </div>
    <section className="rounded-2xl bg-white border border-line overflow-hidden">
      <header className="flex flex-wrap gap-3 justify-between items-center p-4">
        <div>
          <h2 className="font-semibold text-lg text-ink">Participări pe persoană</h2>
          <p className="text-sm text-slate-600">Apasă pe un nume pentru a vedea datele și rolurile.</p>
        </div>
        <select aria-label="Filtrează după rol" className="bg-white rounded-xl px-3 min-h-11 border border-line-strong text-sm"
          value={filter} onChange={e => setFilter(e.target.value as Filter)}>
          <option value="all">Toate rolurile</option>
          <option value="lead">Voci principale</option>
          <option value="backup">Voci de fundal</option>
          {hasAccompaniment && <option value="organ">Acompaniament</option>}
        </select>
      </header>
      {dual && <p className="px-4 pb-4 text-sm text-brand-ink">Acompaniamentul și vocea se contorizează pe roluri și însumează o singură participare la același serviciu.</p>}
      <div className="md:hidden divide-y divide-slate-100 border-t border-line">
        {shown.map(r => <details key={r.id} className="p-4 text-sm">
          <summary className="list-none cursor-pointer">
            <div className="flex items-center gap-2">
              <ChevronDown size={16}/><strong>{r.name}</strong>
              <strong className="ml-auto bg-brand-50 text-brand-ink rounded-lg py-1 px-2">Total · {r.total}</strong>
            </div>
            {primary === r.id && <p className="text-xs text-brand-ink mt-1">Titular la acompaniament</p>}
            <p className="mt-1 text-slate-600">Dimineața {r.morning} · Seara {r.evening}</p>
            <p className="text-slate-600">
              {roleKeys.filter(k => r.skills[k] || r[k])
                .map(k => columns[k] + ' ' + r[k]).join(' · ')}
            </p>
          </summary>
          <div className="mt-2"><Appearances row={r}/></div>
        </details>)}
      </div>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm text-center tabular-nums whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600 border-y border-line">
            <tr>{headers.map(key =>
              <th key={key} className={'px-3 font-medium ' + (key === 'name' ? 'text-left sticky left-0 bg-slate-50' : '')}
                aria-sort={sort === key ? (asc ? 'ascending' : 'descending') : 'none'}>
                <button className="inline-flex items-center gap-1 min-h-11" onClick={() => {
                  setAsc(key === sort ? !asc : true); setSort(key);
                }}>{columns[key]}{sort === key ? (asc ? ' ↑' : ' ↓') : <ArrowUpDown size={12}/>}</button>
              </th>)}</tr>
          </thead>
          <tbody>
            {shown.map(r => <Fragment key={r.id}>
              <tr className="border-b border-line">
                <th scope="row" className="text-left sticky left-0 bg-white px-3 font-medium">
                  <button className="flex gap-2 items-center min-h-11 text-ink" aria-expanded={open === r.id}
                    onClick={() => setOpen(open === r.id ? undefined : r.id)}>
                    <ChevronDown size={15} className={open === r.id ? 'rotate-180' : ''}/>{r.name}
                  </button>
                  {r.id === primary && <span className="block text-xs text-brand-ink ml-6 -mt-2 pb-2">Titular la acompaniament</span>}
                </th>
                {numbers.map(key =>
                  <td key={key} className={r[key] ? 'text-ink' : 'text-slate-400'}>{r[key] || '–'}</td>)}
                <td className={'font-semibold px-4 ' + (r.total ? 'bg-brand-50 text-brand-ink' : 'bg-amber-50 text-amber-900')}>{r.total}</td>
              </tr>
              {open === r.id && <tr><td colSpan={headers.length} className="bg-slate-50 text-left p-4">
                <Appearances row={r}/>
              </td></tr>}
            </Fragment>)}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="text-sm text-slate-500 p-4">Nicio persoană cu acest rol.</p>}
    </section>
  </div>;
}
