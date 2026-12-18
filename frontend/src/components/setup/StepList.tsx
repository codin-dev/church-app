'use client';

import { useEffect, useRef } from 'react';
import { SETUP_STEP_TEXT, visibleSteps, type SetupStep, type SetupSteps } from '@/lib/setup';
import { useProxyManaged } from './ProxyManagedContext';

type StepListProps = {
  steps: SetupSteps;
  current: SetupStep | null;
};

function dotClass(step: SetupStep, steps: SetupSteps, current: SetupStep | null): string {
  if (step === current) return 'choice-solid ring-4 ring-focus/20';
  if (steps[step] === 'done') return 'bg-stone-500';
  if (steps[step] === 'skipped') return 'border-2 border-stone-400 bg-transparent';
  return 'border-2 border-stone-300 bg-transparent';
}

function stateText(step: SetupStep, steps: SetupSteps, current: SetupStep | null): string {
  if (step === current) return 'pasul curent';
  if (steps[step] === 'done') return 'terminat';
  if (steps[step] === 'skipped') return 'sărit';
  return 'urmează';
}

/** The steps as small dots: a column from 768px up, a horizontal bar below. */
export default function StepList({ steps, current }: StepListProps) {
  const currentItem = useRef<HTMLLIElement>(null);
  const proxyManaged = useProxyManaged();
  // In the phone bar the current step may be out of sight
  useEffect(() => {
    currentItem.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [current]);
  return (
    <nav aria-label="Pașii configurării" className="min-w-0">
      <ol className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-0 md:overflow-visible md:pb-0">
        {visibleSteps(proxyManaged).map(step => (
          <li
            key={step}
            ref={step === current ? currentItem : undefined}
            aria-current={step === current ? 'step' : undefined}
            className={`flex shrink-0 items-center gap-3 rounded-full px-3 py-2 text-base md:rounded-none md:px-0 md:py-2.5 ${
              step === current ? 'bg-white font-semibold text-stone-900 md:bg-transparent' : 'text-stone-600'
            }`}
          >
            <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${dotClass(step, steps, current)}`} />
            <span>{SETUP_STEP_TEXT[step].label}</span>
            <span className="sr-only">, {stateText(step, steps, current)}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
