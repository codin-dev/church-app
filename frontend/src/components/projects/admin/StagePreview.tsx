import type { StageInput } from '@/lib/api/projects';
import { formatLei } from '@/lib/projectFormat';

/** Local illustration of the public card (navy). Not the real progress computation. */
export default function StagePreview({ input, raised }: { input: StageInput; raised: number }) {
  let line: string | null = null;
  let ratio: number | null = null;
  if (input.targetMode === 'fixed' && input.targetAmount && input.targetAmount > 0) {
    ratio = Math.min(1, raised / input.targetAmount);
    line = `din ${formatLei(input.targetAmount)}`;
  } else if (input.targetMode === 'open') {
    const next = input.thresholds.find(t => t.amount > raised && Number.isFinite(t.amount));
    line = next
      ? `Următorul obiectiv: ${formatLei(next.amount)}${next.label ? ` — ${next.label}` : ''}`
      : 'Următorul obiectiv se calculează automat după salvare.';
    ratio = next ? Math.min(1, raised / next.amount) : null;
  }

  return (
    <aside aria-label="Preview" className="space-y-3">
      <p className="text-xs font-semibold tracking-widest text-ink-soft">PREVIEW</p>
      <div className="rounded-3xl bg-brand-deep p-6 text-white">
        <h2 className="font-display text-2xl font-semibold">{input.title.trim() || 'Numele etapei'}</h2>
        <p className="mt-4 text-sm text-brand-200">Am strâns</p>
        <p className="font-display text-4xl font-semibold">{formatLei(raised)}</p>
        {ratio !== null && (
          <div aria-hidden="true" className="mt-4 h-3 rounded-full bg-white/15">
            <div className="h-full rounded-full bg-brand-100" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </div>
        )}
        {line && <p className="mt-3 text-brand-100/85">{line}</p>}
      </div>
      <p className="text-sm text-ink-soft">Așa apare etapa pe telefon și pe proiector.</p>
    </aside>
  );
}
