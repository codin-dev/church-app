'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { ComparisonResults } from './ComparisonResults';
import { comparisonEndpoint, sourceLabel, type ComparisonPage, type ComparisonPreview } from './comparison';

const button = 'min-h-10 rounded-xl border border-line-strong px-3 text-sm font-semibold hover:bg-ground disabled:opacity-50';

function countLabel(value: number, singular: string, plural: string) {
  const count = new Intl.NumberFormat('ro').format(value);
  return value === 1 ? `${count} ${singular}` : `${count}${value >= 20 ? ' de' : ''} ${plural}`;
}

export default function ComparisonPanel({ selected, clearSelection, changed }: {
  selected: number[]; clearSelection: () => void; changed: () => void;
}) {
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [estimate, setEstimate] = useState<{ data: ComparisonPreview; selection: string }>();
  const [batchId, setBatchId] = useState<string>();
  const [page, setPage] = useState(1);
  const [progress, setProgress] = useState<ComparisonPage>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const [ready, setReady] = useState(false);
  const ids = scope === 'all' ? null : selected;
  const selection = JSON.stringify(ids);
  const preview = estimate?.selection === selection ? estimate.data : undefined;

  useEffect(() => {
    let active = true;
    api.get<{ id: string | null }>(`${comparisonEndpoint}/latest`).then(({ data }) => {
      if (active && data?.id) setBatchId(data.id);
    }).catch(() => undefined).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!batchId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const { data } = await api.post<ComparisonPage>(`${comparisonEndpoint}/${batchId}/results`, { page });
        if (!active || !data) return;
        setProgress(data);
        if (data.pending) timer = setTimeout(poll, 3000);
      } catch {
        if (active) setError('Progresul nu a putut fi încărcat. Reîncarcă rezultatele.');
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [batchId, page, revision]);

  async function estimateCalls() {
    setBusy(true);
    setError('');
    setEstimate(undefined);
    try {
      const { data } = await api.post<ComparisonPreview>(`${comparisonEndpoint}/preview`, { ids });
      if (data) setEstimate({ data, selection });
    } catch (reason) {
      setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Estimarea nu a putut fi calculată.');
    } finally { setBusy(false); }
  }

  async function start() {
    if (!preview?.members) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post<{ id: string }>(comparisonEndpoint, { ids, ...preview });
      if (data) {
        setPage(1);
        setProgress(undefined);
        setBatchId(data.id);
        setEstimate(undefined);
      }
    } catch (reason) {
      setEstimate(undefined);
      setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Comparația nu a putut fi pornită.');
    } finally { setBusy(false); }
  }

  const pages = progress ? Math.max(1, Math.ceil(progress.total / progress.pageSize)) : 1;
  const running = !!batchId && (!progress || progress.pending > 0);
  return <section className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6" aria-labelledby="comparison-heading">
    <h2 id="comparison-heading" className="text-lg font-semibold">Compară sursele</h2>
    <fieldset className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm" disabled={busy || running}>
      <legend className="sr-only">Adrese de comparat</legend>
      <label className="flex items-center gap-2"><input type="radio" name="comparison-scope" checked={scope === 'all'}
        onChange={() => { setScope('all'); setEstimate(undefined); }}/> Toate persoanele eligibile</label>
      <label className="flex items-center gap-2"><input type="radio" name="comparison-scope" checked={scope === 'selected'}
        onChange={() => { setScope('selected'); setEstimate(undefined); }}/> Persoanele selectate ({selected.length})</label>
      {selected.length > 0 && <button className="underline" onClick={clearSelection}>Golește selecția</button>}
    </fieldset>
    <div className="mt-3 flex flex-wrap gap-2">
      <button className={button} disabled={!ready || busy || running || (scope === 'selected' && !selected.length)} onClick={estimateCalls}>
        Calculează estimarea
      </button>
      {preview && <button className={button + ' bg-brand text-white hover:bg-brand-deep'} disabled={busy || running || !preview.members} onClick={start}>
        Pornește comparația
      </button>}
    </div>
    {preview && <p role="status" className="mt-3 text-sm">
      {countLabel(preview.addresses, 'adresă distinctă', 'adrese distincte')} pentru {countLabel(preview.members, 'persoană', 'persoane')} · până la {countLabel(preview.externalRequests, 'apel extern', 'apeluri externe')}
      {preview.sources.length > 0 && ` (${preview.sources.map(source => sourceLabel[source]).join(', ')})`}.
    </p>}
    {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error} {batchId &&
      <button className="underline" onClick={() => { setError(''); refresh(value => value + 1); }}>Reîncarcă rezultatele</button>}
    </p>}
    {batchId && !progress && !error && <p role="status" className="mt-3 text-sm">Se încarcă progresul…</p>}
    {progress && <>
      <div className="mt-4" role="status">
        <p className="text-sm font-semibold">{progress.total - progress.pending} din {progress.total} verificate</p>
        <progress className="mt-1 h-2 w-full" aria-label="Progresul comparației" max={progress.total || 1} value={progress.total - progress.pending}/>
      </div>
      <ComparisonResults items={progress.items} changed={() => { refresh(value => value + 1); changed(); }}/>
      {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button className={button} onClick={() => setPage(page - 1)} disabled={page === 1}>Pagina anterioară</button>
        Pagina {page} din {pages}
        <button className={button} onClick={() => setPage(page + 1)} disabled={page >= pages}>Pagina următoare</button>
      </div>}
    </>}
  </section>;
}
