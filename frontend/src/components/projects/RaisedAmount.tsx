import { formatAmount } from '@/lib/projectFormat';
import { sizeClasses, toneClasses, type ProgressSize, type ProgressTone } from './progressStyles';

type RaisedAmountProps = {
  raised: number;
  size: ProgressSize;
  tone: ProgressTone;
  /** Line under the amount, e.g. „strânși din 60.000 lei”. */
  caption?: string;
  /** Hide the „Am strâns până acum” label (when the caller already shows one). */
  hideLabel?: boolean;
  /** Smaller sum on the projector, for views that need the height (steps view D). */
  compact?: boolean;
};

/** „Am strâns până acum” + the big serif sum. Shared by every progress view. */
export default function RaisedAmount({ raised, size, tone, caption, hideLabel = false, compact = false }: RaisedAmountProps) {
  const t = toneClasses(tone);
  const s = sizeClasses(size);
  return (
    <div className="min-w-0">
      {!hideLabel && <p className={`${s.label} ${t.soft}`}>Am strâns până acum</p>}
      <p className={`mt-1 font-display font-semibold ${compact ? s.bigCompact : s.big} ${t.text}`}>
        {size === 'screen' ? (
          <>
            {formatAmount(raised)} <span className={s.bigUnit}>lei</span>
          </>
        ) : (
          `${formatAmount(raised)} lei`
        )}
      </p>
      {caption && <p className={`mt-1.5 ${s.label} ${t.soft}`}>{caption}</p>}
    </div>
  );
}
