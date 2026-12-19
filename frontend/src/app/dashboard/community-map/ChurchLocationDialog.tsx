import dynamic from 'next/dynamic';
import { useState } from 'react';
import { X } from 'lucide-react';
import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { api } from '@/lib/api';
import Coordinates from './Coordinates';
import type { Point } from './address-quality/quality';

const PinPickerMap = dynamic(() => import('./address-quality/PinMap').then(module => module.PinPickerMap), {
  ssr: false, loading: () => <div className="grid h-64 place-items-center bg-ground">Se încarcă harta…</div>,
});

export default function ChurchLocationDialog({ initial, fallback, close, saved }: {
  initial?: Point;
  fallback?: Point;
  close: () => void;
  saved: () => void;
}) {
  const [point, setPoint] = useState<Point | null>(initial ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = point && (point.latitude !== initial?.latitude || point.longitude !== initial?.longitude);

  async function save() {
    if (!point || !changed || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.put('/community-map/church-location', point);
      notify.success('Poziția bisericii a fost confirmată.');
      saved();
    } catch (reason) {
      setError(reason instanceof Error && reason.name === 'Error' ? reason.message : 'Poziția nu a putut fi salvată.');
    } finally { setBusy(false); }
  }

  return <Dialog onDismiss={close} busy={busy} modified={!!changed} expanded>
    <div className="max-w-3xl p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2>Poziția bisericii</h2>
        <button data-dismiss aria-label="Închide" className="rounded-lg p-2 hover:bg-ground"><X size={20}/></button>
      </div>
      <p className="my-3 text-sm text-ink-soft">Apropie harta și așază pinul pe clădirea bisericii. De aici se măsoară distanțele în linie dreaptă.</p>
      <PinPickerMap center={initial ?? fallback} zoom={initial ? 18 : fallback ? 13 : 6}
        point={point} onChange={setPoint}/>
      <Coordinates point={point} onChange={setPoint}/>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div data-actions className="mt-5">
        <button data-dismiss>Renunță</button>
        <button onClick={save} disabled={!changed || busy} className="bg-brand text-white disabled:opacity-50">
          {busy ? 'Se salvează…' : 'Confirmă poziția bisericii'}
        </button>
      </div>
    </div>
  </Dialog>;
}
