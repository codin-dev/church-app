import type { StageProgress } from '@/lib/api/projects';

export type ProgressSize = 'screen' | 'card';
export type ProgressTone = 'navy' | 'light';

export interface ProgressProps {
  progress: StageProgress;
  size: ProgressSize;
  tone: ProgressTone;
}

/** Colour classes per tone. On navy the fill is brand-100; on light it is the brand color. Gold never fills. */
export function toneClasses(tone: ProgressTone) {
  return tone === 'navy'
    ? {
        text: 'text-white',
        soft: 'text-brand-100/85',
        eyebrow: 'text-brand-200',
        track: 'bg-white/15',
        fill: 'bg-brand-100',
        dashed: 'border-white/25',
        emphasis: 'text-brand-50',
      }
    : {
        text: 'text-ink',
        soft: 'text-ink-soft',
        eyebrow: 'text-brand-ink',
        track: 'bg-slate-200',
        fill: 'bg-brand',
        dashed: 'border-slate-300',
        emphasis: 'text-brand-ink',
      };
}

/**
 * Type scale per size. 'card' is fixed for phone cards. 'screen' (projector) is proportional to the
 * 1280 px mockups in `cqw` — the width of the nearest `@container` (the 16:9 presentation stage),
 * or the viewport when there is none — so the layout keeps its proportions at 1280 × 720 and 1920 × 1080.
 */
export function sizeClasses(size: ProgressSize) {
  return size === 'screen'
    ? {
        gap: 'gap-[clamp(0.75rem,1.9cqw,2.5rem)]',
        label: 'text-[clamp(1.25rem,2.03cqw,2.5rem)] leading-tight',
        big: 'text-[clamp(3.5rem,10.6cqw,13rem)] leading-none tracking-tight',
        /** The big sum where the view needs the height for something else (steps view D). */
        bigCompact: 'text-[clamp(3rem,7.2cqw,9rem)] leading-none tracking-tight',
        bigUnit: 'text-[0.47em]',
        mid: 'text-[clamp(2.25rem,5cqw,6rem)] leading-none',
        small: 'text-[clamp(1.25rem,1.72cqw,2.125rem)] leading-snug',
        bar: 'h-[clamp(2rem,4.7cqw,5.75rem)] p-[clamp(3px,0.47cqw,9px)]',
        barDuration: 'duration-700',
      }
    : {
        gap: 'gap-3.5',
        label: 'text-[15px] leading-[22px]',
        big: 'text-[2.5rem] leading-none sm:text-[2.75rem]',
        bigCompact: 'text-[2.5rem] leading-none sm:text-[2.75rem]',
        bigUnit: '',
        mid: 'text-2xl leading-tight',
        small: 'text-base leading-6',
        bar: 'h-4 p-[3px]',
        barDuration: 'duration-500',
      };
}

/** Visible width of a bar fill, never below 3 % so a fresh stage still shows a sliver. */
export function fillWidth(ratio: number): string {
  const pct = Math.max(3, Math.min(100, ratio * 100));
  return `${pct}%`;
}

export const REACHED_TEXT = 'Am atins obiectivul. Mulțumim tuturor.';
