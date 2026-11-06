'use client';

import { useState } from 'react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { REGISTRY_TEXT_LIMITS, registryApi, type RegistryEntryDto } from '@/lib/api/registry';
import { formatRegistryNumber } from '@/lib/registryNumber';

interface EditEntryDialogProps {
  entry: RegistryEntryDto;
  onSaved: () => void;
  onClose: () => void;
}

/** Corrects a typo in a manual number's text; the number, date and type never change. */
export default function EditEntryDialog({ entry, onSaved, onClose }: EditEntryDialogProps) {
  const [subject, setSubject] = useState(entry.subject);
  const [counterparty, setCounterparty] = useState(entry.counterparty ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEscapeKey(onClose);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) {
      setError('Scrie pentru ce e numărul.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await registryApi.updateEntryText(entry.id, { subject: subject.trim(), counterparty: counterparty.trim() || null });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Numărul nu a putut fi corectat.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-entry-title"
        className="w-full max-w-lg rounded-t-2xl bg-white p-6 sm:rounded-2xl"
      >
        <h2 id="edit-entry-title" className="mb-4 font-display text-xl font-semibold text-ink">
          Corectezi {formatRegistryNumber(entry.number, entry.registeredOn)}
        </h2>
        <label htmlFor="registry-edit-subject" className="mb-1 block text-sm font-semibold text-slate-800">Pentru ce</label>
        <input
          id="registry-edit-subject"
          value={subject}
          onChange={e => { setSubject(e.target.value); setError(''); }}
          maxLength={REGISTRY_TEXT_LIMITS.subject}
          autoFocus
          aria-invalid={error ? true : undefined}
          className={`${listFieldClass} mb-4`}
        />
        <label htmlFor="registry-edit-counterparty" className="mb-1 block text-sm font-semibold text-slate-800">
          Către / de la cine
        </label>
        <input
          id="registry-edit-counterparty"
          value={counterparty}
          onChange={e => { setCounterparty(e.target.value); setError(''); }}
          maxLength={REGISTRY_TEXT_LIMITS.counterparty}
          className={listFieldClass}
        />
        {error && <p role="alert" className="mt-2 text-base text-red-700">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep disabled:opacity-50 sm:flex-none"
          >
            Salvează
          </button>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Renunță</button>
        </div>
      </form>
    </div>
  );
}
