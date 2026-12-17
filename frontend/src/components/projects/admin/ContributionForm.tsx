'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AdminStageDto, ContributionInput, ContributionMethod } from '@/lib/api/projects';
import MemberPicker from './MemberPicker';
import { fieldClass } from './ThresholdEditor';
import {
  changedContributionFields, fieldForContributionMessage, localToday, toContributionInput, validateContribution,
  type ContributionErrors, type ContributionFormState,
} from './contributionState';

type Props = {
  initial: ContributionFormState;
  stages: AdminStageDto[];
  /** Edit page: the values as stored, used to send only the changed fields. */
  existing?: ContributionInput;
  onSave: (payload: ContributionInput | Partial<ContributionInput>) => Promise<void>;
  onCancel: () => void;
  /** Called after a plain „Salvează” succeeds (not after „Salvează și adaugă alta”). */
  onSaved: () => void;
  onDelete?: () => Promise<void>;
};

const METHODS: { id: ContributionMethod; label: string }[] = [
  { id: 'cash', label: 'Numerar' },
  { id: 'transfer', label: 'Transfer bancar' },
  { id: 'card', label: 'Card' },
];

function Field({ id, label, optional, hint, error, children }: { id: string; label: string; optional?: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold text-ink">
        {label}{optional && <span className="font-normal text-ink-soft"> ({optional})</span>}
      </label>
      <div className="mt-2">{children}</div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-ink-soft">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-800">{error}</p>}
    </div>
  );
}

const describe = (id: string, hint: boolean, error?: string) =>
  [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

export default function ContributionForm({ initial, stages, existing, onSave, onCancel, onSaved, onDelete }: Props) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<ContributionErrors>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof ContributionFormState>(key: K, value: ContributionFormState[K]) => setForm(f => ({ ...f, [key]: value }));
  const stage = stages.find(s => String(s.id) === form.stageId);
  const aggregate = form.kind === 'aggregate';
  const bad = (name: keyof ContributionErrors) => (errors[name] ? true : undefined);

  const submit = async (again: boolean) => {
    setError('');
    setNotice('');
    const found = validateContribution(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    const input = toContributionInput(form);
    const payload = existing ? changedContributionFields(existing, input) : input;
    if (existing && Object.keys(payload).length === 0) {
      onCancel();
      return;
    }
    setBusy(true);
    try {
      await onSave(payload);
      if (again) {
        setForm(f => ({ ...f, amount: '', memberId: null, memberName: '', envelopeCount: '', note: '' }));
        setPickerKey(k => k + 1); // remount the picker so its private search text is cleared too
        setNotice('Contribuția a fost salvată. Poți adăuga următoarea.');
        setBusy(false);
        setTimeout(() => amountRef.current?.focus(), 0);
      } else {
        onSaved();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Contribuția nu a putut fi salvată.';
      const name = fieldForContributionMessage(message);
      if (name) setErrors({ [name]: message });
      else setError(message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!onDelete || !await confirmAction('Ștergi contribuția?', 'Suma va fi scăzută din totalul etapei.', 'Șterge contribuția', true)) return;
    setBusy(true);
    setError('');
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Contribuția nu a putut fi ștearsă.');
      setBusy(false);
    }
  };

  const seg = (on: boolean) => `min-h-12 rounded-[10px] px-3 font-semibold ${on ? 'bg-white text-ink shadow' : 'text-ink-soft hover:text-ink'}`;

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(false); }} noValidate className="flex min-w-0 flex-1 flex-col gap-5">
      <fieldset className="grid grid-cols-2 gap-1 rounded-[14px] bg-ground p-1">
        <legend className="sr-only">Tipul contribuției</legend>
        <button type="button" aria-pressed={!aggregate} onClick={() => set('kind', 'individual')} className={seg(!aggregate)}>De la o persoană</button>
        <button type="button" aria-pressed={aggregate} onClick={() => set('kind', 'aggregate')} className={seg(aggregate)}>Sumă colectată (colectă)</button>
      </fieldset>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field id="contribution-amount" label="Suma" error={errors.amount}>
          <div className="flex items-center gap-2">
            <input id="contribution-amount" ref={amountRef} inputMode="decimal" value={form.amount} onChange={e => set('amount', e.target.value)} aria-invalid={bad('amount')}
              aria-describedby={describe('contribution-amount', false, errors.amount)} className={`${fieldClass} text-xl font-bold`} />
            <span className="font-semibold text-ink-soft">lei</span>
          </div>
        </Field>
        <Field id="contribution-date" label="Data" error={errors.date}>
          <input id="contribution-date" type="date" max={localToday()} value={form.date} onChange={e => set('date', e.target.value)} aria-invalid={bad('date')}
            aria-describedby={describe('contribution-date', false, errors.date)} className={fieldClass} />
        </Field>
      </div>

      <Field id="contribution-stage" label="Pentru" error={errors.stage}>
        <select id="contribution-stage" value={form.stageId} onChange={e => set('stageId', e.target.value)} className={fieldClass}>
          {stages.map(s => (
            <option key={s.id} value={s.id}>{s.title}{s.status === 'active' ? ' (etapa în lucru)' : s.status === 'completed' ? ' (finalizată)' : ''}</option>
          ))}
          <option value="">Proiectul în general</option>
        </select>
      </Field>
      {stage?.status === 'completed' && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Această etapă este finalizată. Contribuția se va adăuga totuși la ea.
        </p>
      )}

      {!aggregate ? (
        <>
          <Field id="contribution-member" label="Membru" optional="opțional" error={errors.member}
            hint="Dacă alegi un membru, el își va vedea contribuția în contul lui. Lasă gol pentru anonim.">
            <MemberPicker key={pickerKey} id="contribution-member" value={form.memberId ? { id: form.memberId, name: form.memberName } : null}
              onChange={m => setForm(f => ({ ...f, memberId: m?.id ?? null, memberName: m?.name ?? '' }))}
              invalid={!!errors.member} describedBy={describe('contribution-member', true, errors.member)} />
          </Field>
          <fieldset>
            <legend className="font-semibold text-ink">Cum a fost dată</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {METHODS.map(m => (
                <label key={m.id} className={`inline-flex min-h-12 items-center gap-3 rounded-xl px-4 font-semibold text-ink ${form.method === m.id ? 'border-2 border-brand bg-brand-50' : 'border border-line'}`}>
                  <input type="radio" name="method" checked={form.method === m.id} onChange={() => set('method', m.id)} className="h-[18px] w-[18px] accent-brand" />
                  {m.label}
                </label>
              ))}
            </div>
            {errors.method && <p id="contribution-method-error" role="alert" className="mt-1 text-sm text-red-800">{errors.method}</p>}
          </fieldset>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field id="contribution-description" label="Descriere" error={errors.description}>
            <input id="contribution-description" value={form.description} placeholder="Colecta de duminică" onChange={e => set('description', e.target.value)}
              aria-invalid={bad('description')} aria-describedby={describe('contribution-description', false, errors.description)} className={fieldClass} />
          </Field>
          <Field id="contribution-envelopes" label="Câte plicuri" optional="opțional" error={errors.envelopeCount}
            hint="Se adaugă la „numărul de contribuții” afișat public.">
            <input id="contribution-envelopes" inputMode="numeric" value={form.envelopeCount} onChange={e => set('envelopeCount', e.target.value)}
              aria-invalid={bad('envelopeCount')} aria-describedby={describe('contribution-envelopes', true, errors.envelopeCount)} className={fieldClass} />
          </Field>
        </div>
      )}

      <Field id="contribution-note" label="Notă internă" optional="nu apare public" error={errors.note}>
        <textarea id="contribution-note" rows={2} value={form.note} onChange={e => set('note', e.target.value)} className={fieldClass} />
      </Field>

      <div aria-live="polite">{notice && <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-900">{notice}</p>}</div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        {onDelete && (
          <button type="button" onClick={remove} disabled={busy} className="mr-auto min-h-12 rounded-xl border border-red-200 bg-white px-6 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60">
            Șterge contribuția
          </button>
        )}
        <button type="button" onClick={onCancel} className={`${onDelete ? '' : 'mr-auto '}min-h-12 rounded-xl px-5 font-semibold text-ink hover:bg-ground`}>Anulează</button>
        {!existing && (
          <button type="button" disabled={busy} onClick={() => void submit(true)} className="min-h-12 rounded-xl border border-line bg-white px-5 font-semibold text-ink hover:bg-ground disabled:opacity-60">
            Salvează și adaugă alta
          </button>
        )}
        <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-deep disabled:opacity-60">
          {busy ? 'Se salvează…' : 'Salvează'}
        </button>
      </div>
    </form>
  );
}
