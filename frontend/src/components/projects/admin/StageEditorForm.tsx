'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { StageInput, StageStatus } from '@/lib/api/projects';
import { todayInBucharest } from '@/lib/projectFormat';
import DisplayStylePicker from './DisplayStylePicker';
import StagePreview from './StagePreview';
import TargetModePicker from './TargetModePicker';
import ThresholdEditor, { fieldClass } from './ThresholdEditor';
import {
  changedFields, fieldForServerMessage, toInput, validateForm,
  type FieldErrors, type StageFormState,
} from './stageForm';

type Props = {
  initial: StageFormState;
  /** Existing stage: the values as stored, used to send only the changed fields. */
  existing?: { input: StageInput; completedAt: string | null; raised: number };
  onSave: (payload: StageInput | Partial<StageInput>) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
};

const STATUSES: { id: StageStatus; label: string }[] = [
  { id: 'planned', label: 'Planificată' },
  { id: 'active', label: 'În derulare' },
  { id: 'completed', label: 'Finalizată' },
];

const today = todayInBucharest;

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold text-ink">{label}</label>
      <div className="mt-1">{children}</div>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-800">{error}</p>}
    </div>
  );
}

export default function StageEditorForm({ initial, existing, onSave, onCancel, onDelete }: Props) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof StageFormState>(key: K, value: StageFormState[K]) => setForm(f => ({ ...f, [key]: value }));

  const completedAt = existing?.completedAt ?? today();
  const previewInput = useMemo(() => toInput(form, completedAt), [form, completedAt]);
  const invalid = (name: keyof FieldErrors) => (errors[name] ? true : undefined);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validateForm(form);
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    const input = toInput(form, completedAt);
    const payload = existing ? changedFields(existing.input, input) : input;
    if (existing && Object.keys(payload).length === 0) {
      onCancel();
      return;
    }
    setBusy(true);
    try {
      await onSave(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Etapa nu a putut fi salvată.';
      const name = fieldForServerMessage(message);
      if (name) setErrors({ [name]: message });
      else setError(message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!onDelete || !await confirmAction(`Ștergi etapa „${initial.title}”?`, 'După ștergere, nu o mai poți recupera.', 'Șterge etapa', true)) return;
    setBusy(true);
    setError('');
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Etapa nu a putut fi ștearsă.');
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={submit} noValidate className="max-w-3xl space-y-6">
        <Field id="stage-title" label="Numele etapei" error={errors.title}>
          <input id="stage-title" value={form.title} onChange={e => set('title', e.target.value)} aria-invalid={invalid('title')} aria-describedby={errors.title ? 'stage-title-error' : undefined} className={fieldClass} />
        </Field>
        <Field id="stage-description" label="Ce vom face cu banii" hint="Apare pe pagina publică. Scrie pe înțelesul tuturor." error={errors.description}>
          <textarea id="stage-description" rows={3} value={form.description} onChange={e => set('description', e.target.value)} className={fieldClass} />
        </Field>

        <TargetModePicker value={form.mode} onChange={mode => set('mode', mode)} />

        {form.mode === 'fixed' && (
          <div className="space-y-5">
            <Field id="stage-target" label="Suma necesară" error={errors.targetAmount}>
              <div className="flex max-w-xs items-center gap-2">
                <input id="stage-target" inputMode="decimal" value={form.targetAmount} onChange={e => set('targetAmount', e.target.value)} aria-invalid={invalid('targetAmount')} aria-describedby={errors.targetAmount ? 'stage-target-error' : undefined} className={fieldClass} />
                <span className="text-ink-soft">lei</span>
              </div>
            </Field>
            <DisplayStylePicker value={form.displayStyle} onChange={style => set('displayStyle', style)} />
            {form.displayStyle === 'bricks' && (
              <Field id="stage-brick" label="Cât valorează o cărămidă" error={errors.brickValue}>
                <div className="flex max-w-xs items-center gap-2">
                  <input id="stage-brick" inputMode="decimal" value={form.brickValue} onChange={e => set('brickValue', e.target.value)} aria-invalid={invalid('brickValue')} aria-describedby={errors.brickValue ? 'stage-brick-error' : undefined} className={fieldClass} />
                  <span className="text-ink-soft">lei</span>
                </div>
              </Field>
            )}
          </div>
        )}
        {form.mode === 'open' && (
          <ThresholdEditor rows={form.thresholds} onChange={rows => set('thresholds', rows)} autoThresholds={form.autoThresholds} onAutoChange={v => set('autoThresholds', v)} error={errors.thresholds} />
        )}
        {form.mode === 'none' && (
          <p className="rounded-xl bg-ground px-4 py-3 text-ink-soft">Pe pagina publică se vede doar cât s-a strâns, fără progress bar.</p>
        )}

        <fieldset>
          <legend className="font-semibold text-ink">Starea etapei</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {STATUSES.map(s => (
              <button key={s.id} type="button" aria-pressed={form.status === s.id} onClick={() => set('status', s.id)}
                className={`min-h-12 rounded-xl px-5 font-semibold ${form.status === s.id ? 'border-2 border-brand bg-brand-50 text-ink' : 'border border-line bg-white text-ink hover:bg-ground'}`}>
                {s.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" checked={form.isPublic} onChange={e => set('isPublic', e.target.checked)} className="h-5 w-5 accent-brand" />
          <span className="font-semibold text-ink">Vizibilă pe pagina publică</span>
        </label>

        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          {onDelete && (
            <button type="button" onClick={remove} disabled={busy} className="mr-auto min-h-12 rounded-xl border border-red-200 bg-white px-6 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60">
              Șterge etapa
            </button>
          )}
          <button type="button" onClick={onCancel} className={`${onDelete ? '' : 'ml-auto '}min-h-12 rounded-xl border border-line bg-white px-6 font-semibold text-ink hover:bg-ground`}>Anulează</button>
          <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-deep disabled:opacity-60">
            {busy ? 'Se salvează…' : 'Salvează etapa'}
          </button>
        </div>
      </form>
      <StagePreview input={previewInput} raised={existing?.raised ?? 0} />
    </div>
  );
}
