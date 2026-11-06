'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { registryApi } from '@/lib/api/registry';

/** Closes a finished year after a confirmation; afterwards the year is read-only. */
export default function CloseYearButton({ year, onClosed }: { year: number; onClosed: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEscapeKey(() => setConfirming(false), confirming);

  const close = async () => {
    setSaving(true);
    setError('');
    try {
      await registryApi.closeYear(year);
      setConfirming(false);
      onClosed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anul nu a putut fi închis.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setConfirming(true)} className={secondaryButtonClass}>
        <Lock className="h-5 w-5" aria-hidden="true" />
        Închide anul {year}
      </button>
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="close-year-title" className="w-full max-w-lg rounded-t-2xl bg-white p-6 sm:rounded-2xl">
            <p id="close-year-title" className="text-lg text-ink">
              Închizi anul {year}? După închidere nu se mai poate modifica nimic în el.
            </p>
            {error && <p role="alert" className="mt-3 text-base text-red-700">{error}</p>}
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={close}
                disabled={saving}
                className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep disabled:opacity-50 sm:flex-none"
              >
                Închide anul
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={secondaryButtonClass}>Renunță</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
