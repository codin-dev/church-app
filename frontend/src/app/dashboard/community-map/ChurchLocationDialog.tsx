import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import Coordinates from './Coordinates';
import type { Point } from './address-quality/quality';

const PinPickerMap = dynamic(() => import('./address-quality/PinMap').then(module => module.PinPickerMap), {
  ssr: false, loading: () => <div className="grid h-64 place-items-center bg-ground">Se încarcă harta…</div>,
});

type Preview = {
  address: string;
  locality: string;
  pin: Point | null;
  version: string;
  needsConfirmation: boolean;
  published: boolean;
};

export default function ChurchLocationDialog({ initial, fallback, close, saved }: {
  initial?: Point;
  fallback?: Point;
  close: () => void;
  saved: () => void;
}) {
  const [point, setPoint] = useState<Point | null>(initial ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { hasRole } = useAuth();
  const canPublish = hasRole('admin');
  const [preview, setPreview] = useState<Preview>();
  const changed = point && (point.latitude !== preview?.pin?.latitude || point.longitude !== preview?.pin?.longitude);

  useEffect(() => {
    let active = true;
    api.get<Preview>('/community-map/church-location').then(response => {
      if (!active || !response.data) return;
      setPreview(response.data);
      setPoint(response.data.pin);
    }).catch(() => {
      if (active) setError('Poziția curentă nu a putut fi încărcată.');
    });
    return () => { active = false; };
  }, []);

  async function save() {
    if (!point || !preview || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.put('/community-map/church-location', { ...point, version: preview.version });
      notify.success('Poziția bisericii a fost confirmată.');
      saved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Poziția nu a putut fi salvată.');
    } finally { setBusy(false); }
  }

  async function setPublication(published: boolean) {
    if (!preview || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.put('/community-map/church-location/publication', { published, version: preview.version });
      notify.success(published ? 'Pinul este vizibil pe pagina publică.' : 'Pinul a fost ascuns de pe pagina publică.');
      saved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Vizibilitatea pinului nu a putut fi schimbată.');
    } finally { setBusy(false); }
  }

  return <Dialog onDismiss={close} busy={busy} modified={!!changed} expanded>
    <div className="max-w-3xl p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2>Poziția bisericii</h2>
        <button data-dismiss aria-label="Închide" className="rounded-lg p-2 hover:bg-ground"><X size={20}/></button>
      </div>
      <p className="my-3 text-sm text-ink-soft">Apropie harta și așază pinul pe clădirea bisericii. De aici se măsoară distanțele în linie dreaptă.</p>
      {preview && <>
        {preview.address ? <p className="mb-3 text-sm font-medium">{[preview.address, preview.locality].filter(Boolean).join(', ')}</p>
          : <p className="mb-3 text-sm">Completează adresa din Setări Biserică pentru a publica pinul.</p>}
        {preview.needsConfirmation && preview.pin &&
          <p role="status" className="mb-3 text-sm">Adresa s-a schimbat. Verifică și reconfirmă poziția înainte de publicare.</p>}
        <PinPickerMap center={preview.pin ?? fallback} zoom={preview.pin ? 18 : fallback ? 13 : 6}
          point={point} onChange={setPoint}/>
        <Coordinates point={point} onChange={setPoint}/>
        {canPublish && preview.pin && <p className="mt-3 text-sm text-ink-soft">
          {preview.published ? 'Pinul este vizibil pe pagina publică.' : 'Pinul este vizibil doar în aplicație.'}
        </p>}
      </>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div data-actions className="mt-5">
        <button data-dismiss>Renunță</button>
        <button onClick={save} disabled={!preview || !point || (!changed && !preview.needsConfirmation) || busy} className="bg-brand text-white disabled:opacity-50">
          {busy ? 'Se salvează…' : 'Confirmă poziția bisericii'}
        </button>
        {canPublish && preview?.published &&
          <button onClick={() => setPublication(false)} disabled={busy}>Ascunde pinul public</button>}
        {canPublish && preview?.pin && preview.address && !preview.needsConfirmation && !preview.published &&
          <button onClick={() => setPublication(true)} disabled={!!changed || busy}>Publică pinul</button>}
      </div>
    </div>
  </Dialog>;
}
