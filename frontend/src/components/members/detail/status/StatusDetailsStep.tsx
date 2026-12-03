'use client';

import { choiceFor, type StatusForm } from '@/lib/memberStatusChange';

interface Props {
  form: StatusForm;
  today: string;
  onChange: (patch: Partial<StatusForm>) => void;
}

const inputClass =
  'w-full rounded-xl border border-slate-300 px-3 py-3 focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/20';
const labelClass = 'mb-1 block text-sm font-semibold text-slate-800';

/** Step 2: only the fields the chosen status needs; the date defaults to today but can go back */
export default function StatusDetailsStep({ form, today, onChange }: Props) {
  const choice = choiceFor(form.status!);
  return (
    <div className="space-y-4">
      <p className="text-base font-semibold text-slate-900">{choice.title}</p>

      <div>
        <label htmlFor="status-date" className={labelClass}>{choice.dateLabel}</label>
        <input id="status-date" type="date" max={today} value={form.effectiveDate}
          onChange={e => onChange({ effectiveDate: e.target.value })} className={inputClass} />
      </div>

      {choice.needsChurch && (
        <div>
          <label htmlFor="status-church" className={labelClass}>Biserica la care merge</label>
          <input id="status-church" type="text" maxLength={255} value={form.transferToChurch}
            onChange={e => onChange({ transferToChurch: e.target.value })}
            placeholder="Biserica Speranța, Oraș Fictiv" className={inputClass} />
        </div>
      )}

      {(choice.needsReason || choice.value === 'active') && (
        <div>
          <label htmlFor="status-reason" className={labelClass}>{choice.needsReason ? 'Motiv' : 'Motiv (opțional)'}</label>
          {choice.reasons.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {choice.reasons.map(reason => (
                <button key={reason} type="button" onClick={() => onChange({ reason })}
                  aria-pressed={form.reason === reason}
                  className={`min-h-10 rounded-full border px-3 text-sm ${
                    form.reason === reason ? 'border-brand bg-brand-50 text-brand-ink' : 'border-line-strong bg-surface text-slate-700 hover:bg-slate-50'
                  }`}>
                  {reason}
                </button>
              ))}
            </div>
          )}
          <input id="status-reason" type="text" maxLength={500} value={form.reason}
            onChange={e => onChange({ reason: e.target.value })}
            placeholder={choice.reasons.length ? 'Alt motiv' : ''} className={inputClass} />
        </div>
      )}

      <div>
        <label htmlFor="status-notes" className={labelClass}>Note (opțional)</label>
        <textarea id="status-notes" rows={2} value={form.notes}
          onChange={e => onChange({ notes: e.target.value })} className={inputClass} />
      </div>
    </div>
  );
}
