'use client';

import { useState } from 'react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { REGISTRY_TEXT_LIMITS, registryApi, type RegistryEntryDto } from '@/lib/api/registry';

interface CancelEntryDialogProps {
  entry: RegistryEntryDto;
  onCancelled: () => void;
  onClose: () => void;
}

/** Asks why the number is cancelled; the row stays in the registry, struck through. */
export default function CancelEntryDialog({ entry, onCancelled, onClose }: CancelEntryDialogProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEscapeKey(onClose);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Scrie motivul anulării.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await registryApi.cancel(entry.id, reason.trim());
      onCancelled();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Numărul nu a putut fi anulat.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-entry-title"
        className="w-full max-w-lg rounded-t-2xl bg-white p-6 sm:rounded-2xl"
      >
        <h2 id="cancel-entry-title" className="mb-2 font-display text-xl font-semibold text-ink">Anulezi nr. {entry.number}?</h2>
        <p className="mb-4 text-base text-ink-soft wrap-anywhere">{entry.subject}</p>
        <label htmlFor="registry-cancel-reason" className="mb-1 block text-sm font-semibold text-slate-800">Motivul anulării</label>
        <input
          id="registry-cancel-reason"
          value={reason}
          onChange={e => { setReason(e.target.value); setError(''); }}
          maxLength={REGISTRY_TEXT_LIMITS.cancelReason}
          autoFocus
          aria-invalid={error ? true : undefined}
          className={listFieldClass}
        />
        {error && <p role="alert" className="mt-2 text-base text-red-700">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-red-700 px-5 font-semibold text-white hover:bg-red-800 disabled:opacity-50 sm:flex-none"
          >
            Anulează numărul
          </button>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Renunță</button>
        </div>
      </form>
    </div>
  );
}
