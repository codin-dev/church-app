import { useEffect, useRef, type ReactNode } from 'react';
import { SETUP_STEP_TEXT, visibleSteps, type SetupStep, type SetupSteps } from '@/lib/setup';
import SetupPreview, { EMPTY_PREVIEW, type PreviewValues } from './SetupPreview';
import { useProxyManaged } from './ProxyManagedContext';
import StepList from './StepList';

type SetupShellProps = {
  step: SetupStep;
  steps?: SetupSteps;
  onContinue: () => void;
  onBack?: () => void;
  onSkip?: () => void;
  preview?: PreviewValues;
  /** When the step is a form: the Continue button submits it instead of calling onContinue. */
  formId?: string;
  continueLabel?: string;
  busy?: boolean;
  hideContinue?: boolean;
  /** Replaces the step's own question (the closing page has its own). */
  heading?: string;
  /** The closing page: no step is the current one. */
  closing?: boolean;
  /** The Continue button waits (for example until the saved values have been read). */
  continueDisabled?: boolean;
  children: ReactNode;
};

const secondaryButton =
  'inline-flex min-h-12 items-center justify-center rounded-xl border border-stone-300 bg-white px-5 text-base font-semibold text-stone-800 transition hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60';

/** The frame of every step: the steps on the left, the form in the middle, the preview on the right (under the form on a phone). */
export default function SetupShell({
  step, steps = {}, onContinue, onBack, onSkip, preview = EMPTY_PREVIEW, formId, continueLabel = 'Continuă', busy = false, hideContinue = false, heading: headingText, closing = false, continueDisabled = false, children,
}: SetupShellProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Each step mounts its own shell, so a new step moves focus to its heading. The administrator step leaves it to its own field.
  useEffect(() => {
    if (step !== 'admin') heading.current?.focus();
  }, [step, headingText]);
  const order = visibleSteps(useProxyManaged());
  const index = order.indexOf(step) + 1;
  return (
    <div className="min-h-screen bg-[#faf5ea] text-stone-900">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
        <p className="text-base font-semibold text-stone-600">{closing ? 'Ultima pagină' : `Pasul ${index} din ${order.length}`}</p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[170px_minmax(0,1fr)_250px] md:gap-8 lg:grid-cols-[200px_minmax(0,1fr)_320px] lg:gap-10">
          <StepList steps={steps} current={closing ? null : step} />
          <main className="min-w-0">
            <section className="rounded-3xl border border-[#e6dcc6] bg-white p-5 shadow-xl shadow-stone-900/5 sm:p-8" aria-labelledby="step-heading">
              <h1 id="step-heading" ref={heading} tabIndex={-1} className="font-display outline-none text-3xl font-semibold tracking-tight text-stone-900">{headingText ?? SETUP_STEP_TEXT[step].title}</h1>
              <div className="mt-6">{children}</div>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                {!hideContinue && <button
                  type={formId ? 'submit' : 'button'}
                  form={formId}
                  onClick={formId ? undefined : onContinue}
                  disabled={busy || continueDisabled}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 text-base font-semibold text-white transition hover:bg-brand-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60"
                >
                  {busy ? 'Se trimite…' : continueLabel}
                </button>}
                {onBack && <button type="button" onClick={onBack} disabled={busy} className={secondaryButton}>Înapoi</button>}
                {onSkip && <button type="button" onClick={onSkip} disabled={busy} className={secondaryButton}>Sari peste</button>}
              </div>
            </section>
          </main>
          <SetupPreview values={preview} />
        </div>
      </div>
    </div>
  );
}
