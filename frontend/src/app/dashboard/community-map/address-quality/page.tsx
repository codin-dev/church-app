'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, Pencil, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { categories, formatted, keys, label, type AddressRow, type Category, type ListResult } from './quality';
import ComparisonPanel from './ComparisonPanel';
import GeocodingAttribution from './GeocodingAttribution';
import ReviewDialog from './ReviewDialog';

export default function AddressQualityPage() {
  const { hasPermission } = useAuth();
  if (!['view_members', 'view_community_map', 'view_map_locations'].every(hasPermission)) {
    return <p role="alert">Nu ai acces la adresele de pe hartă.</p>;
  }
  return <AddressList editable={hasPermission('edit_members')} />;
}

const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold hover:bg-ground disabled:opacity-50';

function AddressList({ editable }: { editable: boolean }) {
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [data, setData] = useState<ListResult>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<'automatic' | 'comparison'>('automatic');
  const [selected, setSelected] = useState<number[]>([]);
  const [review, setReview] = useState<{ row: AddressRow; mode: 'address' | 'pin' }>();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    let pendingTimer: ReturnType<typeof setTimeout> | undefined;
    async function fetchPage() {
      try {
        const response = await api.post<ListResult>('/community-map/address-quality', { category, page, search });
        if (!active) return;
        if (!response.data) throw new Error();
        if (page > 1 && !response.data.items.length) setPage(1);
        setData(response.data);
        if (response.data.items.some(row => row.job === 'pending')) {
          pendingTimer = setTimeout(fetchPage, 10000);
        }
      } catch {
        if (active) { setFailed(true); setData(undefined); }
      } finally { if (active) setLoading(false); }
    }
    const timer = setTimeout(fetchPage, search ? 250 : 0);
    return () => { active = false; clearTimeout(timer); clearTimeout(pendingTimer); };
  }, [category, page, search, revision]);

  const counts = data?.counts ?? {};
  const total = keys.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
  const count = category === 'all' ? total : counts[category] ?? 0;
  const pages = Math.ceil(count / (data?.pageSize ?? 25));
  function select(key: typeof category) {
    setCategory(key);
    setPage(1);
  }
  function reload() { refresh(value => value + 1); }

  return (
    <div className="mx-auto max-w-6xl text-ink">
      <Link href="/dashboard/community-map" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
        <ArrowLeft size={16}/> Harta comunității
      </Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Calitatea adreselor</h1>
          <p className="mt-1 text-sm text-ink-soft">Verifică adresele persoanelor active și precizia localizării pe hartă.</p>
        </div>
        <button className={action} onClick={reload} disabled={loading}><RefreshCw size={16}/> Reîncarcă</button>
      </div>
      {editable && <div className="mb-4 flex flex-wrap gap-2">
        <button className={action} aria-pressed={mode === 'automatic'} onClick={() => setMode('automatic')}>Geocodare automată</button>
        <button className={action} aria-pressed={mode === 'comparison'} onClick={() => setMode('comparison')}>Compară sursele</button>
      </div>}
      {mode === 'automatic' && <p className="mb-4 text-sm text-ink-soft">
        Adresele noi sau modificate sunt căutate mai întâi în indexul local. Dacă lipsește o potrivire la număr stradal,
        sunt încercați furnizorii externi activați de administrator.
      </p>}
      {editable && mode === 'comparison' && <ComparisonPanel selected={selected}
        clearSelection={() => setSelected([])} changed={reload}/>}
      <section className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6" aria-label="Filtre">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => select('all')} aria-pressed={category === 'all'}
            className="flex items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
            <span className="text-2xl tabular-nums text-ink">{data ? total : '–'}</span>
            {search ? 'rezultate în toate categoriile' : 'Toate persoanele'}
          </button>
          <label className="relative w-full sm:max-w-sm">
            <Search size={17} className="absolute left-3 top-3 text-ink-muted"/>
            <input type="search" value={search} maxLength={255} aria-label="Caută după nume sau adresă"
              placeholder="Caută după nume sau adresă" className="w-full rounded-xl border border-line-strong bg-ground py-2 pl-10 pr-3"
              onChange={event => { setSearch(event.target.value); setPage(1); }}/>
          </label>
        </div>
        <div aria-hidden className="my-4 flex h-2 overflow-hidden rounded-full bg-ground">
          {keys.map(key => <span key={key} className={categories[key].dot}
            style={{ width: ((counts[key] ?? 0) * 100 / (total || 1)) + '%' }}/>)}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {keys.map(key => (
            <button key={key} aria-pressed={category === key} onClick={() => select(category === key ? 'all' : key)}
              className={'rounded-xl border p-3 text-left hover:border-brand ' + (category === key ? 'border-brand bg-brand-50 ring-1 ring-brand' : 'border-line')}>
              <span className="flex items-center gap-2 text-sm font-medium"><span className={'size-2 shrink-0 rounded-full ' + categories[key].dot}/>{categories[key].label}</span>
              <span className="mt-1 block text-xl font-semibold tabular-nums">{data ? counts[key] ?? 0 : '–'}</span>
            </button>
          ))}
        </div>
      </section>
      <section aria-busy={loading} className="mt-5 divide-y divide-line rounded-2xl border border-line bg-surface shadow-sm">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <h2 className="font-semibold">{category === 'all' ? 'Persoane' : categories[category].label} · {count}</h2>
          {category !== 'all' && <button className="text-sm font-semibold text-brand-ink" onClick={() => select('all')}>Elimină filtrul</button>}
        </div>
        {failed ? <p role="alert" className="p-5">Lista nu a putut fi încărcată. <button className="underline" onClick={reload}>Încearcă din nou</button></p>
          : loading ? <p role="status" className="p-5">Se încarcă…</p>
          : !data?.items.length ? <p className="p-5 text-ink-soft">Nu există persoane pentru această selecție.</p>
          : data.items.map(row => (
            <div key={row.id} className="flex flex-wrap items-center gap-3 p-4 sm:px-5">
              {editable && mode === 'comparison' && row.address_city?.trim() &&
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" checked={selected.includes(row.id)}
                    aria-label={`Selectează ${row.full_name}`}
                    onChange={event => {
                      const checked = event.target.checked;
                      setSelected(current => checked ? [...current, row.id] : current.filter(id => id !== row.id));
                    }}/>
                  <span className="sr-only">Selectează</span>
                </label>}
              <div className="min-w-0 grow basis-full break-words md:basis-52">
                <p className="font-semibold">{row.full_name}</p>
                <p className="mt-1 text-sm text-ink-soft">{formatted(row)}</p>
              </div>
              <span className="flex w-full items-center gap-2 text-sm text-ink-soft md:w-48">
                <span className={'size-2 rounded-full ' + categories[row.category].dot}/>{label(row)}
              </span>
              {editable && <div className="flex flex-wrap gap-2">
                <button className={action} onClick={() => setReview({ row, mode: 'address' })}><Pencil size={15}/> Adresă</button>
                {row.address_city?.trim() && <button className={action + ' text-brand-ink'} onClick={() => setReview({ row, mode: 'pin' })}>
                  <MapPin size={16}/> {row.category === 'confirmed' ? 'Mută pinul' : 'Verifică pe hartă'}
                </button>}
              </div>}
            </div>
          ))}
        {pages > 1 && <div className="flex items-center justify-between p-4 text-sm">
          <button className={action} disabled={page === 1 || loading} onClick={() => setPage(page - 1)} aria-label="Pagina anterioară"><ArrowLeft size={17}/></button>
          Pagina {page} din {pages}
          <button className={action} disabled={page >= pages || loading} onClick={() => setPage(page + 1)} aria-label="Pagina următoare"><ArrowRight size={17}/></button>
        </div>}
      </section>
      <GeocodingAttribution/>
      {editable && review && <ReviewDialog {...review} onClose={() => setReview(undefined)} onSaved={() => { setReview(undefined); reload(); }}/>}
    </div>
  );
}
