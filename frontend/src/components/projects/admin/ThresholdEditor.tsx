import { Trash2 } from 'lucide-react';
import type { ThresholdRow } from './stageForm';

export const fieldClass = 'w-full min-h-12 rounded-xl border border-line bg-white px-4 py-2 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30';

type Props = {
  rows: ThresholdRow[];
  onChange: (rows: ThresholdRow[]) => void;
  autoThresholds: boolean;
  onAutoChange: (value: boolean) => void;
  error?: string;
};

export default function ThresholdEditor({ rows, onChange, autoThresholds, onAutoChange, error }: Props) {
  const update = (i: number, patch: Partial<ThresholdRow>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-ink">Milestones (opțional)</h3>
        <p className="text-sm text-ink-soft">Fiecare milestone spune ce putem face când ajungem la suma lui. Pe proiector se vede doar următorul.</p>
      </div>
      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={i} className="flex flex-wrap items-start gap-3">
            <div className="flex w-44 items-center gap-2">
              <input
                aria-label={`Milestone ${i + 1}: suma`}
                inputMode="decimal"
                value={r.amount}
                onChange={e => update(i, { amount: e.target.value })}
                aria-invalid={error ? true : undefined}
                className={fieldClass}
              />
              <span className="text-ink-soft">lei</span>
            </div>
            <input
              aria-label={`Milestone ${i + 1}: ce realizăm`}
              value={r.label}
              onChange={e => update(i, { label: e.target.value })}
              className={`${fieldClass} min-w-48 flex-1`}
            />
            <button
              type="button"
              aria-label="Șterge milestone-ul"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-ground"
            >
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <button
        type="button"
        onClick={() => onChange([...rows, { amount: '', label: '' }])}
        className="min-h-12 rounded-xl border border-line bg-white px-5 font-semibold text-ink hover:bg-ground"
      >
        + Adaugă milestone
      </button>
      <label className="flex min-h-12 items-start gap-3">
        <input type="checkbox" checked={autoThresholds} onChange={e => onAutoChange(e.target.checked)} className="mt-1 h-5 w-5 accent-brand" />
        <span>
          <span className="font-semibold text-ink">După ultimul milestone, arată automat următoarea sumă rotundă</span>
          <span className="block text-sm text-ink-soft">ex: 15.000 → 20.000 → 25.000 lei</span>
        </span>
      </label>
    </div>
  );
}
