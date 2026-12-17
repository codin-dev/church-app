'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { useState } from 'react';
import { Lock } from 'lucide-react';
import { secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { registryApi } from '@/lib/api/registry';

/** Closes a finished year after a confirmation; afterwards the year is read-only. */
export default function CloseYearButton({ year, onClosed }: { year: number; onClosed: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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
        <Dialog onDismiss={() => setConfirming(false)} labelledBy="close-year-title" busy={saving}>
          <div className="w-full max-w-lg rounded-t-2xl bg-white p-6 sm:rounded-2xl">
            <h2 id="close-year-title">Închizi anul {year}?</h2>
            <p className="mt-2 text-ink-soft">După închidere nu se mai poate modifica nimic în el.</p>
            {error && <p role="alert" className="mt-3 text-base text-red-700">{error}</p>}
            <div data-actions className="mt-5 flex gap-3">
              <button type="button" data-dismiss data-initial-focus className={secondaryButtonClass}>Renunță</button>
              <button
                type="button"
                onClick={close}
                disabled={saving}
                className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep disabled:opacity-50 sm:flex-none"
              >
                Închide anul
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
