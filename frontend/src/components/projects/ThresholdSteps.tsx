import { Check } from 'lucide-react';
import type { Threshold } from '@/lib/api/projects';
import { formatLei } from '@/lib/projectFormat';
import RaisedAmount from './RaisedAmount';
import { sizeClasses, toneClasses, type ProgressProps, type ProgressTone } from './progressStyles';

type StepKind = 'reached' | 'current' | 'hint';
type Step = { kind: StepKind; threshold: Threshold; ratio: number };

const BADGE: Record<StepKind, string> = {
  reached: 'Atins',
  current: 'Obiectivul de acum',
  hint: 'Următorul obiectiv',
};

function stepStyles(kind: StepKind, tone: ProgressTone) {
  const navy = tone === 'navy';
  const card = {
    reached: navy ? 'border border-white/15' : 'border border-line',
    current: navy ? 'border-2 border-brand-100 bg-white/10' : 'border-2 border-brand bg-white shadow-navy',
    hint: `border-2 border-dashed ${navy ? 'border-white/25' : 'border-line-strong'}`,
  }[kind];
  const badge = {
    reached: 'bg-emerald-50 text-emerald-700',
    current: navy ? 'bg-brand-100 text-brand-deep' : 'bg-brand-50 text-brand-ink',
    hint: navy ? 'bg-white/10 text-brand-100' : 'bg-slate-100 text-ink-soft',
  }[kind];
  const fill = kind === 'reached' ? (navy ? 'bg-emerald-400' : 'bg-emerald-600') : navy ? 'bg-brand-100' : 'bg-brand';
  return { card, badge, fill };
}

/** Design D: open target with announced steps — last reached, current, and a faint hint of the next. */
export default function ThresholdSteps({ progress, size, tone }: ProgressProps) {
  const t = toneClasses(tone);
  const s = sizeClasses(size);
  if (progress.mode !== 'open') return <RaisedAmount raised={progress.raised} size={size} tone={tone} />;

  const lastReached = progress.reachedThresholds[progress.reachedThresholds.length - 1];
  const steps: Step[] = [];
  if (lastReached) steps.push({ kind: 'reached', threshold: lastReached, ratio: 1 });
  if (progress.next) steps.push({ kind: 'current', threshold: progress.next, ratio: (progress.pctToNext ?? 0) / 100 });
  if (progress.after) steps.push({ kind: 'hint', threshold: progress.after, ratio: 0 });

  const screen = size === 'screen';
  const columns = screen ? { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' }[steps.length] ?? 'grid-cols-1' : 'grid-cols-1';
  const ariaLabel = progress.next
    ? `Am strâns ${formatLei(progress.raised)}; obiectivul de acum este ${formatLei(progress.next.amount)}, ${progress.pctToNext ?? 0} la sută`
    : `Am strâns ${formatLei(progress.raised)}; toate obiectivele anunțate au fost atinse`;

  const note = <p className={`${s.small} ${t.soft}`}>Nu avem o sumă finală. Când atingem un obiectiv, îl anunțăm pe următorul.</p>;

  return (
    <div className={`flex flex-col ${s.gap}`}>
      {screen ? (
        // On the projector the sum is smaller and shares its row with the note, so three steps fit in 16:9.
        <div className="flex items-end justify-between gap-x-10">
          <RaisedAmount raised={progress.raised} size={size} tone={tone} compact />
          <div className="max-w-[36cqw] pb-[0.6cqw] text-right">{note}</div>
        </div>
      ) : (
        <RaisedAmount raised={progress.raised} size={size} tone={tone} />
      )}
      <div role="img" aria-label={ariaLabel} className={`grid ${columns} ${screen ? 'gap-[clamp(1rem,1.9cqw,2.25rem)]' : 'gap-3'}`}>
        {steps.map(step => {
          const st = stepStyles(step.kind, tone);
          return (
            <div key={step.kind} className={`flex flex-col ${screen ? 'gap-[clamp(0.5rem,0.9cqw,1.25rem)]' : 'gap-2.5'} ${step.kind === 'hint' ? 'opacity-55' : ''}`}>
              <div className={`overflow-hidden rounded-full ${t.track} ${screen ? 'h-[clamp(0.75rem,1.1cqw,1.25rem)]' : 'h-2.5'}`}>
                <div className={`h-full rounded-full ${st.fill}`} style={{ width: `${Math.round(Math.max(0, Math.min(1, step.ratio)) * 100)}%` }} />
              </div>
              <div className={`flex flex-col rounded-3xl ${screen ? 'gap-[clamp(0.25rem,0.5cqw,0.75rem)] px-[clamp(1rem,1.9cqw,2.5rem)] py-[clamp(0.75rem,1.3cqw,1.75rem)]' : 'gap-2 p-4'} ${st.card}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className={`rounded-full px-3 py-1 font-semibold ${screen ? 'text-[clamp(1rem,1.25cqw,1.5rem)]' : 'text-sm'} ${st.badge}`}>{BADGE[step.kind]}</span>
                  {step.kind === 'reached' && (
                    <Check className={`${screen ? 'h-[clamp(1.5rem,2.2cqw,2.5rem)] w-[clamp(1.5rem,2.2cqw,2.5rem)]' : 'h-5 w-5'} ${tone === 'navy' ? 'text-emerald-300' : 'text-emerald-600'}`} strokeWidth={2.5} aria-hidden="true" />
                  )}
                </div>
                {/* Read in order: badge → what → how much. */}
                {step.threshold.label && (
                  <p className={`font-semibold ${screen ? 'text-[clamp(1.25rem,1.72cqw,2.125rem)] leading-tight' : 'text-lg leading-6'} ${t.text}`}>
                    {step.threshold.label}
                  </p>
                )}
                <p className={`font-display font-semibold ${screen ? 'text-[clamp(1.75rem,2.9cqw,3.5rem)] leading-tight' : 'text-2xl'} ${t.text}`}>
                  {formatLei(step.threshold.amount)}
                </p>
                {step.kind === 'current' && progress.remainingToNext !== null && (
                  <p className={`${s.small} font-semibold ${t.emphasis}`}>Mai avem nevoie de {formatLei(progress.remainingToNext)}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {!screen && note}
    </div>
  );
}
