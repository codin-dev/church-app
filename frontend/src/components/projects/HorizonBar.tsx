import { Check } from 'lucide-react';
import { formatAmount, formatLei } from '@/lib/projectFormat';
import RaisedAmount from './RaisedAmount';
import { fillWidth, sizeClasses, toneClasses, type ProgressProps } from './progressStyles';

const FADE = 'linear-gradient(90deg, #000 0%, transparent 100%)';

/**
 * Design E: open target with automatic thresholds only. The solid part (first 80 %) spans
 * 0 → next.amount and fills to raised / next.amount (not pctToNext, which is step-relative);
 * a faded dashed extension hints at the threshold after it.
 */
export default function HorizonBar({ progress, size, tone }: ProgressProps) {
  const t = toneClasses(tone);
  const s = sizeClasses(size);
  if (progress.mode !== 'open') return <RaisedAmount raised={progress.raised} size={size} tone={tone} />;

  const { raised, next, after, reachedThresholds } = progress;
  const screen = size === 'screen';
  const footer = <p className={`${s.small} ${t.soft}`}>Nu avem o sumă finală — fiecare contribuție contează.</p>;

  const chips = reachedThresholds.length > 0 && (
    <ul className="flex flex-wrap gap-2" aria-label="Obiective atinse">
      {reachedThresholds.map(th => (
        <li
          key={th.amount}
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 ${screen ? 'text-[clamp(1rem,1.56cqw,1.875rem)]' : 'text-sm'} ${
            tone === 'navy' ? 'bg-white/10 text-brand-50' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          <Check className={screen ? 'h-[1em] w-[1em]' : 'h-4 w-4'} strokeWidth={2.5} aria-hidden="true" />
          {formatLei(th.amount)} atins
        </li>
      ))}
    </ul>
  );

  if (!next) {
    return (
      <div className={`flex flex-col ${s.gap}`}>
        <RaisedAmount raised={raised} size={size} tone={tone} />
        {chips}
        {footer}
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${s.gap}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <RaisedAmount raised={raised} size={size} tone={tone} />
        {chips}
      </div>

      <div
        role="img"
        aria-label={`Am strâns ${formatLei(raised)}; următorul obiectiv este ${formatLei(next.amount)}`}
        className={`flex items-stretch ${screen ? 'h-[clamp(2rem,4.7cqw,5.75rem)]' : 'h-4'}`}
      >
        <div className={`basis-4/5 rounded-l-full ${t.track} ${screen ? 'p-[clamp(3px,0.47cqw,9px)]' : 'p-[3px]'}`}>
          <div
            className={`h-full rounded-full ${t.fill} transition-[width] ${s.barDuration} ease-out`}
            style={{ width: fillWidth(raised / next.amount) }}
          />
        </div>
        <div
          className={`flex-1 rounded-r-full border-2 border-l-0 border-dashed ${t.dashed}`}
          style={{ maskImage: FADE, WebkitMaskImage: FADE }}
          aria-hidden="true"
        />
      </div>

      <div className={`flex ${s.small}`}>
        <div className="flex basis-4/5 justify-between gap-2 pr-0.5">
          <span className={t.eyebrow}>0</span>
          <span className={`font-semibold ${t.text}`}>Următorul obiectiv: {formatLei(next.amount)}</span>
        </div>
        {after && <span className={`min-w-0 flex-1 text-right ${screen ? '' : 'text-sm'} ${tone === 'navy' ? 'text-brand-100/45' : 'text-ink-muted'}`}>apoi {formatAmount(after.amount)}</span>}
      </div>

      {/* On the projector the remaining sum and the footnote share one line to keep the view within 16:9. */}
      <div className={screen ? 'flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2' : `flex flex-col ${s.gap}`}>
        {progress.remainingToNext !== null && (
          <p className={`${s.small} ${t.text}`}>
            Mai sunt <strong className="font-semibold">{formatLei(progress.remainingToNext)}</strong> până la următorul obiectiv
          </p>
        )}
        {footer}
      </div>
    </div>
  );
}
