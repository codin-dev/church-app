'use client';

import { useState } from 'react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { registryApi } from '@/lib/api/registry';

interface StartNumberBannerProps {
  year: number;
  startNumber: number;
  onConfirmed: () => void;
}

/** Shown to the registry manager until the year's start number is confirmed. */
export default function StartNumberBanner({ year, startNumber, onConfirmed }: StartNumberBannerProps) {
  const [value, setValue] = useState(String(startNumber));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await registryApi.setStartNumber(year, Number(value));
      onConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Numărul de pornire nu a putut fi salvat.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
      <p className="text-base text-amber-950">
        Registrul pornește de la nr. {startNumber}. Alege un număr mai mare decât orice număr dat anul acesta,
        inclusiv cele date pe WhatsApp sau pe hârtie.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input
          type="number"
          min={1}
          inputMode="numeric"
          aria-label="Numărul de pornire"
          value={value}
          onChange={e => { setValue(e.target.value); setError(''); }}
          className={`${listFieldClass} w-32`}
        />
        <button type="submit" disabled={saving} className={`${secondaryButtonClass} flex-none`}>Confirmă</button>
      </div>
      {error && <p role="alert" className="mt-2 text-base text-red-700">{error}</p>}
    </form>
  );
}
