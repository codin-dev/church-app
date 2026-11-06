import { formatAmount, formatLei } from '@/lib/projectFormat';
import RaisedAmount from './RaisedAmount';
import { fillWidth, REACHED_TEXT, sizeClasses, toneClasses, type ProgressProps } from './progressStyles';

/** Design A (projector) / the phone card: raised amount, fixed-target bar, remaining or thanks. */
export default function ProgressBar({ progress, size, tone }: ProgressProps) {
  const t = toneClasses(tone);
  const s = sizeClasses(size);
  if (progress.mode !== 'fixed') return <RaisedAmount raised={progress.raised} size={size} tone={tone} />;

  const { raised, target, remaining, pct, reached } = progress;
  const label = `Am strâns ${formatLei(raised)} din ${formatLei(target)}, ${pct} la sută`;
  const bar = (
    <div role="img" aria-label={label} className={`rounded-full ${t.track} ${s.bar}`}>
      <div
        className={`h-full rounded-full ${t.fill} transition-[width] ${s.barDuration} ease-out`}
        style={{ width: fillWidth(raised / target) }}
      />
    </div>
  );

  if (size === 'card') {
    return (
      <div className={`flex flex-col ${s.gap}`}>
        <div className="flex items-end justify-between gap-4">
          <RaisedAmount raised={raised} size={size} tone={tone} hideLabel caption={`strânși din ${formatLei(target)}`} />
          <p className={`shrink-0 pb-7 font-display text-3xl font-semibold leading-none ${t.emphasis}`}>{pct}%</p>
        </div>
        {bar}
        {reached ? (
          <p className={`${s.small} font-semibold ${t.text}`}>{REACHED_TEXT}</p>
        ) : (
          <p className={`${s.small} ${t.text}`}>
            Mai avem nevoie de <strong className="font-semibold">{formatLei(remaining)}</strong>
          </p>
        )}
      </div>
    );
  }

  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => formatAmount(Math.round(target * f)) + (f === 1 ? ' lei' : ''));
  return (
    <div className={`flex flex-col ${s.gap}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <RaisedAmount raised={raised} size={size} tone={tone} />
        {reached ? (
          <p className={`font-display font-semibold ${s.mid} text-right ${t.text}`}>
            <span className="block">Am atins obiectivul.</span> <span className="block">Mulțumim tuturor.</span>
          </p>
        ) : (
          <div className="text-right">
            <p className={`${s.label} ${t.soft}`}>Mai avem nevoie de</p>
            <p className={`mt-1 font-display font-semibold ${s.mid} ${t.emphasis}`}>{formatLei(remaining)}</p>
          </div>
        )}
      </div>
      {bar}
      <div className={`flex justify-between ${s.small} ${t.eyebrow}`} aria-hidden="true">
        {ticks.map((tick, i) => (
          <span key={i}>{tick}</span>
        ))}
      </div>
    </div>
  );
}
