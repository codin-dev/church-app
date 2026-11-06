'use client';

import { useState } from 'react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import {
  REGISTRY_TEXT_LIMITS, registryApi, type RegistryDirection, type RegistryEntryDto,
} from '@/lib/api/registry';
import { formatRegistryNumber, registryToday } from '@/lib/registryNumber';

interface TakeNumberFormProps {
  nextNumber: number;
  onTaken: (entry: RegistryEntryDto) => void;
  onClose: () => void;
}

const DIRECTIONS: { value: RegistryDirection; label: string }[] = [
  { value: 'out', label: 'Ieșire (document trimis)' },
  { value: 'in', label: 'Intrare (document primit)' },
];

/** Inline form on wider screens, a bottom sheet on phones. Errors come from the server as they are. */
export default function TakeNumberForm({ nextNumber, onTaken, onClose }: TakeNumberFormProps) {
  const [direction, setDirection] = useState<RegistryDirection>('out');
  const [counterparty, setCounterparty] = useState('');
  const [subject, setSubject] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEscapeKey(onClose);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      onTaken(await registryApi.takeNumber({ direction, subject, counterparty }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Numărul nu a putut fi cerut.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-slate-950/50 sm:hidden" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={submit}
        aria-labelledby="take-number-title"
        className="fixed inset-x-0 bottom-0 z-50 max-h-[90vh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-sheet sm:static sm:z-auto sm:max-h-none sm:rounded-2xl sm:border sm:border-line-strong sm:shadow-sm"
      >
        <h2 id="take-number-title" className="mb-4 font-display text-xl font-semibold text-ink">
          Număr nou: {formatRegistryNumber(nextNumber, registryToday())}
        </h2>
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex">
          {DIRECTIONS.map(d => (
            <button
              key={d.value}
              type="button"
              onClick={() => setDirection(d.value)}
              aria-pressed={direction === d.value}
              className={`min-h-12 rounded-xl border px-4 text-base font-semibold transition ${
                direction === d.value ? 'border-brand bg-brand-50 text-brand-ink' : 'border-line-strong bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
        <label htmlFor="registry-counterparty" className="mb-1 block text-sm font-semibold text-slate-800">Către / de la cine</label>
        <input
          id="registry-counterparty"
          value={counterparty}
          onChange={e => setCounterparty(e.target.value)}
          placeholder="Primăria Sibiu"
          maxLength={REGISTRY_TEXT_LIMITS.counterparty}
          className={`${listFieldClass} mb-4`}
        />
        <label htmlFor="registry-subject" className="mb-1 block text-sm font-semibold text-slate-800">Pentru ce</label>
        <input
          id="registry-subject"
          value={subject}
          onChange={e => { setSubject(e.target.value); setError(''); }}
          placeholder="Adresă privind autorizația pentru tabără"
          maxLength={REGISTRY_TEXT_LIMITS.subject}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'registry-take-error' : undefined}
          className={listFieldClass}
        />
        {error && <p id="registry-take-error" role="alert" className="mt-2 text-base text-red-700">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button type="submit" disabled={saving} className={primaryButtonClass}>Cere numărul</button>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Renunță</button>
        </div>
      </form>
    </>
  );
}
