'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import { emptyMemberForm, SECTION_FIELDS } from '@/lib/memberForm';
import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import AddressSection from '@/components/members/form/AddressSection';
import { exactPoint, formatted, label, type AddressRow, type Point } from './quality';

const PinMap = dynamic(() => import('./PinMap'), {
  ssr: false, loading: () => <div className="grid h-64 place-items-center bg-ground">Se încarcă harta…</div>,
});

interface Props {
  row: AddressRow;
  mode: 'pin' | 'address';
  onClose: () => void;
  onSaved: () => void;
}

const fields = SECTION_FIELDS.address.filter((field): field is Extract<keyof AddressRow, `address_${string}`> =>
  field.startsWith('address_'));
function initialForm(row: AddressRow) {
  const form = emptyMemberForm(false);
  for (const field of fields) form[field] = String(row[field] ?? '');
  return form;
}

export default function ReviewDialog({ row, mode, onClose, onSaved }: Props) {
  const isPin = mode === 'pin';
  const [form, setForm] = useState(() => initialForm(row));
  const [point, setPoint] = useState(() => exactPoint(row));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = isPin ? !!point && (point.latitude !== row.latitude || point.longitude !== row.longitude || !exactPoint(row))
    : fields.some(field => form[field] !== String(row[field] ?? ''));

  async function save() {
    if (busy || (isPin ? !point : !changed)) return;
    setBusy(true);
    setError('');
    try {
      const address = Object.fromEntries(fields.map(field => {
        const value = form[field].trim();
        const numeric = field === 'address_floor' || field === 'address_appartment_no';
        return [field, numeric ? (value ? Number(value) : null) : value];
      }));
      await api.put('/community-map/members/' + row.id + '/' + mode, {
        version: row.version, ...(isPin ? point : { address }),
      });
      notify.success(isPin ? 'Poziția a fost confirmată.' : 'Adresa a fost actualizată.');
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Modificarea nu a putut fi salvată.');
    } finally { setBusy(false); }
  }

  return <Dialog onDismiss={onClose} busy={busy} modified={changed} expanded={isPin}>
    <div className="max-w-3xl p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2>{isPin ? 'Verifică poziția pe hartă' : 'Modifică adresa'}</h2>
        <button data-dismiss aria-label="Închide" className="rounded-lg p-2 hover:bg-ground"><X size={20}/></button>
      </div>
      <p className="font-semibold">{row.full_name}</p>
      {isPin ? <>
        <p className="mb-3 text-sm text-ink-soft">{formatted(row)}</p>
        <p className="mb-3 rounded-xl bg-ground p-3 text-sm"><strong>{label(row)}. </strong>
          {exactPoint(row) ? 'Trage pinul sau apasă pe hartă pentru a-l muta.'
            : 'Apropie harta și apasă pe clădire pentru a alege poziția. Zona punctată, dacă apare, este orientativă.'}</p>
        <PinMap row={row} point={point} onChange={setPoint}/>
        <Coordinates point={point} onChange={setPoint}/>
      </> : <div className="mt-4">
        <AddressSection form={form} idPrefix="review" onChange={patch => setForm(prev => ({ ...prev, ...patch }))}/>
        <p className="mt-4 text-sm text-ink-soft">Schimbarea adresei elimină pinul vechi și reia localizarea dacă există o localitate.</p>
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div data-actions className="mt-5">
        <button data-dismiss className="rounded-xl">Renunță</button>
        <button className="rounded-xl bg-brand text-white disabled:opacity-50" onClick={save}
          disabled={busy || (isPin ? !point || (row.category === 'confirmed' && !changed) : !changed)}>
          {busy ? 'Se salvează…' : isPin ? 'Confirmă poziția' : 'Salvează adresa'}
        </button>
      </div>
    </div>
  </Dialog>;
}

function Coordinates({ point, onChange }: { point: Point | null; onChange: (p: Point) => void }) {
  const [text, setText] = useState('');
  const values = text.trim().split(/[,;\s]+/).map(Number);
  const valid = /^-?\d+(?:\.\d+)?(?:\s*[,;]\s*|\s+)-?\d+(?:\.\d+)?$/.test(text.trim()) && values.length === 2 && values.every(Number.isFinite) &&
    Math.abs(values[0]) <= 85.051128 && Math.abs(values[1]) <= 180;
  return <div className="mt-3 text-sm">
    <p aria-live="polite" className="tabular-nums text-ink-soft">
      {point ? 'Poziție aleasă: ' + point.latitude.toFixed(6) + ', ' + point.longitude.toFixed(6) : 'Nu ai ales încă o poziție.'}
    </p>
    <details className="mt-2">
      <summary className="cursor-pointer font-semibold text-brand-ink">Introdu coordonatele</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <input aria-label="Latitudine, longitudine" placeholder="Latitudine, longitudine" value={text}
          onChange={event => setText(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-line-strong px-3 py-2"/>
        <button className="rounded-lg border border-line-strong px-3 py-2 font-semibold disabled:opacity-50"
          disabled={!valid} onClick={() => { onChange({ latitude: values[0], longitude: values[1] }); setText(''); }}>Aplică pe hartă</button>
      </div>
      {text && !valid && <p className="mt-1 text-ink-soft">Folosește grade zecimale, de exemplu 45.123, 25.456.</p>}
    </details>
  </div>;
}
