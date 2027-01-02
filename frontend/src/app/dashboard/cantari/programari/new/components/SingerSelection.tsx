import { useState } from 'react';
import { ChevronDown, Search, Users } from 'lucide-react';
import type { Singer } from '@/lib/api/singing';

type Props = {
  singers: Singer[];
  selectedIds?: number[];
  onChange: (ids?: number[]) => void;
};

export default function SingerSelection({ singers, selectedIds, onChange }: Props) {
  const [query, setQuery] = useState('');
  const selected = new Set(selectedIds ?? singers.map(singer => singer.member_id));
  const count = singers.filter(singer => selected.has(singer.member_id)).length;
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const matches = singers.filter(singer => normalize(singer.member_name).includes(normalize(query.trim())));
  const update = (id: number, checked: boolean) => {
    const ids = singers.filter(singer => singer.member_id === id ? checked : selected.has(singer.member_id))
      .map(singer => singer.member_id);
    onChange(ids.length === singers.length ? undefined : ids);
  };

  return <details className="group/singers rounded-2xl border border-line bg-white shadow-sm">
    <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl p-4 text-sm hover:bg-slate-50 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
      <Users size={18} className="shrink-0 text-brand-ink" aria-hidden="true"/>
      <span className="mr-auto font-semibold">Cântăreți pentru această programare</span>
      <span aria-live="polite" className="rounded-full bg-brand-50 px-2.5 py-1 font-semibold tabular-nums text-brand-ink">
        {count} din {singers.length} selectați
      </span>
      <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open/singers:rotate-180"/>
    </summary>
    <div className="space-y-3 border-t border-line p-4 text-sm">
      <p className="text-slate-600">Bifează persoanele pe care le poate folosi generatorul pentru această programare.</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="flex min-h-11 min-w-48 flex-1 items-center gap-2 rounded-xl border border-line-strong px-3 focus-within:ring-2 focus-within:ring-brand">
          <Search size={16} className="shrink-0 text-slate-500" aria-hidden="true"/>
          <input className="w-full min-w-0 bg-transparent outline-none" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="Caută cântăreț" placeholder="Caută după nume"/>
        </label>
        <button type="button" className="min-h-11 font-medium text-brand-ink disabled:opacity-40"
          disabled={selectedIds === undefined} onClick={() => onChange()}>Selectează-i pe toți</button>
        <button type="button" className="min-h-11 font-medium text-brand-ink disabled:opacity-40"
          disabled={!count} onClick={() => onChange([])}>Deselectează-i pe toți</button>
      </div>
      {!count && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Selectează cel puțin o persoană ca să poți genera echipele.</p>}
      {matches.length ? <ul className="grid max-h-60 gap-x-5 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2">
        {matches.map(singer => <li key={singer.member_id}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1 hover:bg-slate-50">
            <input type="checkbox" className="size-4 shrink-0 accent-brand" checked={selected.has(singer.member_id)}
              onChange={event => update(singer.member_id, event.target.checked)}/>
            <span>{singer.member_name}</span>
          </label>
        </li>)}
      </ul> : <p className="p-2 text-slate-600">Niciun cântăreț găsit.</p>}
    </div>
  </details>;
}
