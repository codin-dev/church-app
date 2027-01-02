'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarOff, UserRound } from 'lucide-react';
import { availabilityApi, Coordinator, ScheduleKind } from '@/lib/api/availability';

export default function ScheduleCoordinator({ kind }: { kind: ScheduleKind }) {
  const [data, setData] = useState<Coordinator>();
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    availabilityApi.coordinator(kind).then(res => {setData(res.data); setSelected(res.data?.id ?? null);})
      .catch(() => setError('Nu am putut încărca responsabilul.'));
  }, [kind]);

  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try {
      const res = await availabilityApi.setCoordinator(kind, selected);
      setData(res.data); setSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Nu am putut salva responsabilul.'); }
    finally { setBusy(false); }
  }

  return <section className="mb-6 p-4 sm:p-5 rounded-2xl border border-line bg-white shadow-sm space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold text-ink"><UserRound size={19} className="text-brand-ink"/>
        {kind === 'singing' ? 'Liderul cântărilor' : 'Responsabilul programărilor de slujire'}</h2>
      <Link href="/dashboard/availability" className="inline-flex items-center gap-2 text-sm font-medium text-brand-ink min-h-11">
        <CalendarOff size={17}/> Indisponibilitățile mele
      </Link>
    </div>
    <p className="text-sm text-slate-600">Primește alerte doar când o persoană deja programată anunță că nu poate participa.</p>
    {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
    {data && <>
      <div className="flex flex-wrap gap-2 items-center">
        <select aria-label="Responsabilul programărilor" value={selected ?? ''} disabled={busy}
          onChange={e => {setSelected(Number(e.target.value) || null); setSaved(false);}}
          className="min-w-0 max-w-full w-full sm:w-auto sm:min-w-64 border border-line-strong rounded-xl min-h-12 px-3 bg-white text-sm">
          <option value="">Nicio persoană desemnată</option>
          {data.candidates.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button disabled={busy || selected === data.id} onClick={save}
          className="w-full sm:w-auto bg-brand text-white rounded-xl min-h-12 px-4 font-medium disabled:opacity-50">Salvează</button>
      </div>
      {!data.candidates.length ? <p className="text-sm text-amber-800">Nu există membri activi cu un cont autorizat să gestioneze aceste programări.</p> : !data.id && <p className="text-sm text-amber-800">Desemnează o persoană cu acces la aceste programări pentru a primi alertele.</p>}
      {saved && <p role="status" className="text-sm text-emerald-800">Responsabilul a fost actualizat.</p>}
    </>}
  </section>;
}
