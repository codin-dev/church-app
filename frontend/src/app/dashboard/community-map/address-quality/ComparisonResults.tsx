'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { api } from '@/lib/api';
import { comparisonEndpoint, distance, maximumDifference, metersLabel, precisionLabel, resultLabel,
  sourceLabel, type Candidate, type ComparisonItem, type Source } from './comparison';

const CandidateMap = dynamic(() => import('./PinMap').then(module => module.PinPickerMap), {
  ssr: false, loading: () => <div role="status" className="grid h-64 place-items-center bg-ground">Se încarcă harta…</div>,
});

type Proposal = { item: ComparisonItem; point: Candidate; source: Source };

export function ComparisonResults({ items, changed }: { items: ComparisonItem[]; changed: () => void }) {
  const [proposal, setProposal] = useState<Proposal>();

  return <>
    <ul className="mt-4 divide-y divide-line border-t border-line">
      {items.map(item => <li key={item.id} className="py-4">
        <p className="font-semibold">{item.name ?? 'Persoană indisponibilă'}</p>
        {item.address && <p className="break-words text-sm text-ink-soft">{item.address}</p>}
        {item.state === 'pending' && <p className="mt-2 text-sm">În așteptare</p>}
        {item.state === 'stale' && <p className="mt-2 text-sm">Adresa sau statutul s-a schimbat. Rezultatele au fost eliminate.</p>}
        {item.results && <CandidateList item={item} review={setProposal}/>}
      </li>)}
    </ul>
    {proposal && <ProposalDialog {...proposal} close={() => setProposal(undefined)} saved={() => {
      setProposal(undefined);
      changed();
    }}/>}
  </>;
}

function CandidateList({ item, review }: { item: ComparisonItem; review: (proposal: Proposal) => void }) {
  const results = item.results ?? [];
  const { meters, names } = maximumDifference(results);
  const numberOfPoints = results.filter(({ result }) => result.status === 'located').length;
  const incomplete = results.some(({ result }) => result.status === 'quota' || result.status === 'unavailable' || result.status === 'failed');
  return <>
    <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {results.map(({ result, source }) => (
        <li key={source} className="rounded-xl border border-line bg-ground p-3 text-sm">
          <p className="font-semibold">{sourceLabel[source]}</p>
          {result.status !== 'located' ? <p>{resultLabel[result.status]}</p> : <>
            <p>{precisionLabel[result.precision]}</p>
            <p className="break-words tabular-nums text-ink-soft">{result.latitude.toFixed(5)}, {result.longitude.toFixed(5)}</p>
            {result.precision === 'house' && item.state === 'compared' && item.version && !item.manualPin &&
              <button className="mt-2 min-h-10 font-semibold text-brand-ink underline"
                onClick={() => review({ item, point: result, source })}>Verifică propunerea</button>}
          </>}
        </li>
      ))}
    </ul>
    {numberOfPoints > 1 && <p className={meters >= 50 ? 'mt-2 font-semibold text-amber-800' : 'mt-2 text-sm text-ink-soft'}>
      Diferență maximă între surse {metersLabel(meters)}{names && ` (${names})`}
    </p>}
    {incomplete && <p className="mt-2 text-sm font-medium text-amber-800">Comparație incompletă</p>}
    {item.manualPin && <p className="mt-2 text-sm">{item.state === 'applied' ? 'Propunerea a fost confirmată.' : 'Pinul confirmat manual este protejat.'}</p>}
  </>;
}

function ProposalDialog({ item, point, source, close, saved }: Proposal & { close: () => void; saved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = item.currentLatitude !== null && item.currentLongitude !== null
    ? { latitude: item.currentLatitude, longitude: item.currentLongitude } : null;

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.put(`${comparisonEndpoint}/jobs/${item.id}/pin`, { source, version: item.version });
      notify.success('Poziția a fost confirmată.');
      saved();
    } catch (reason) {
      setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Poziția nu a putut fi confirmată.');
    } finally { setBusy(false); }
  }

  return <Dialog onDismiss={close} busy={busy} expanded>
    <div className="max-w-3xl p-4 sm:p-6">
      <h2>Verifică propunerea</h2>
      <p className="mt-2 font-semibold">{item.name}</p>
      <p className="mb-3 text-sm text-ink-soft">{item.address} · {sourceLabel[source]}</p>
      <CandidateMap center={point} zoom={18} point={point} label="Harta propunerii"/>
      {current && <p className="mt-3 text-sm">Pinul actual {current.latitude.toFixed(5)}, {current.longitude.toFixed(5)} ·
        Diferență {metersLabel(distance(current, point))}
      </p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div data-actions className="mt-5">
        <button data-dismiss>Renunță</button>
        <button className="bg-brand text-white" disabled={busy} onClick={save}>
          {busy ? 'Se salvează…' : current ? 'Înlocuiește și confirmă pinul' : 'Confirmă poziția'}
        </button>
      </div>
    </div>
  </Dialog>;
}
