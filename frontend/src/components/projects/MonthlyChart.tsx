import { formatAmount, formatMonthLongRo, formatMonthRo } from '@/lib/projectFormat';

type MonthlyChartProps = {
  history: { month: string; cumulative: number }[];
  /** Fixed-target stages only: draws the dashed target line. */
  target?: number | null;
};

const PLOT_HEIGHT = 150;

function compact(n: number): string {
  if (n < 1000) return formatAmount(Math.round(n));
  return `${(n / 1000).toLocaleString('ro-RO', { maximumFractionDigits: 1 })}k`;
}

/** Screen G „Cum am strâns, lună de lună”: cumulative total per month. Render only with ≥ 2 months. */
export default function MonthlyChart({ history, target }: MonthlyChartProps) {
  const max = Math.max(target ?? 0, ...history.map(h => h.cumulative), 1);
  const cols = { gridTemplateColumns: `repeat(${history.length}, minmax(0, 1fr))` };
  const label =
    'Total strâns pe luni: ' +
    history.map(h => `${formatMonthLongRo(h.month)} ${formatAmount(h.cumulative)}`).join(', ') +
    ' lei' +
    (target ? `, din ${formatAmount(target)}` : '');
  const targetTop = target ? (1 - target / max) * PLOT_HEIGHT : null;

  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-line bg-white p-5 sm:p-6">
      <h2 className="text-xl font-bold leading-7 tracking-tight text-ink">Cum am strâns, lună de lună</h2>
      <div className={target ? 'pt-6' : ''}>
        <div role="img" aria-label={label} className="relative grid items-end gap-2 sm:gap-3" style={{ ...cols, height: PLOT_HEIGHT + 24 }}>
          {targetTop !== null && (
            <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-line-strong" style={{ top: targetTop + 24 }} aria-hidden="true">
              <span className="absolute -top-6 right-0 text-[13px] leading-[18px] text-ink-muted">Obiectiv {formatAmount(target!)}</span>
            </div>
          )}
          {history.map((h, i) => (
            <div key={h.month} className="flex h-full min-w-0 flex-col items-center justify-end gap-1.5" aria-hidden="true">
              <span className="text-xs font-semibold leading-4 text-slate-700">{compact(h.cumulative)}</span>
              <div
                className={`w-full rounded-b rounded-t-lg ${i === history.length - 1 ? 'bg-brand' : 'bg-brand-300'}`}
                style={{ height: Math.max(2, Math.round((h.cumulative / max) * PLOT_HEIGHT)) }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-2 text-center text-[13px] leading-[18px] text-ink-soft sm:gap-3" style={cols} aria-hidden="true">
        {history.map(h => (
          <span key={h.month}>{formatMonthRo(h.month)}</span>
        ))}
      </div>
    </section>
  );
}
