'use client';

import { ReactNode, RefObject } from 'react';
import Link from 'next/link';

interface DashboardWizardFrameProps {
  eyebrow: string;
  title: string;
  intro: string;
  backHref: string;
  backLabel: string;
  steps: string[];
  stepTitles: string[];
  step: number;
  /** Highest step already reached: labels up to it can be clicked */
  maxVisited: number;
  error: string;
  loading: boolean;
  submitLabel: string;
  loadingLabel: string;
  reviewedOnce: boolean;
  topRef: RefObject<HTMLDivElement | null>;
  onBack: () => void;
  onNext: () => void;
  onSubmit: () => void;
  onJump: (step: number) => void;
  children: ReactNode;
}

/** The step-by-step frame of the dashboard wizards: dark header with progress, the step, back / continue */
export default function DashboardWizardFrame({
  eyebrow, title, intro, backHref, backLabel, steps, stepTitles, step, maxVisited, error, loading,
  submitLabel, loadingLabel, reviewedOnce, topRef, onBack, onNext, onSubmit, onJump, children,
}: DashboardWizardFrameProps) {
  const lastStep = steps.length - 1;
  return (
    <div className="mx-auto max-w-3xl" ref={topRef}>
      <Link href={backHref} className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 transition hover:text-brand-deep focus:outline-none focus:ring-2 focus:ring-focus">
        <span aria-hidden="true">←</span> {backLabel}
      </Link>

      <section className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-300/50">
        <header className="bg-slate-950 px-6 py-7 text-white sm:px-10 sm:py-9">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-200">{eyebrow}</p>
          <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-xl leading-6 text-slate-300">{intro}</p>
          <ol className="mt-8 grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
            aria-label={`Pasul ${step + 1} din ${steps.length}`}>
            {steps.map((label, index) => {
              const reachable = index <= maxVisited && index !== step && !loading;
              const content = (
                <>
                  <span className={`block h-1.5 rounded-full ${index <= step ? 'wizard-progress' : 'bg-slate-700'}`} />
                  <span className={`mt-2 block text-xs sm:text-sm ${index <= step ? 'font-semibold text-white' : 'text-slate-400'}`}>
                    <span className="hidden sm:inline">{index + 1}. </span>{label}
                  </span>
                </>
              );
              return (
                <li key={label} aria-current={index === step ? 'step' : undefined}>
                  {reachable ? (
                    <button type="button" onClick={() => onJump(index)}
                      className="w-full rounded text-left hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-brand-300">
                      {content}
                    </button>
                  ) : content}
                </li>
              );
            })}
          </ol>
        </header>

        <div className="px-5 py-7 sm:px-10 sm:py-9">
          <div className="mb-7">
            <p className="text-sm font-semibold text-brand-ink">PASUL {step + 1} DIN {steps.length}</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{stepTitles[step]}</h2>
          </div>

          {error && (
            <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-medium text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={event => { event.preventDefault(); if (step === lastStep) onSubmit(); else onNext(); }} noValidate>
            {children}

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:justify-between">
              {step > 0 ? (
                <button type="button" onClick={onBack} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">
                  ← Înapoi
                </button>
              ) : (
                <Link href={backHref} className="inline-flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">
                  Renunță
                </Link>
              )}
              <button type="submit" disabled={loading}
                className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:cursor-wait disabled:bg-brand-300">
                {step === lastStep
                  ? (loading ? loadingLabel : submitLabel)
                  : reviewedOnce ? 'Salvează și revino la verificare →' : 'Continuă →'}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
