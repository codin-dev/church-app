'use client';

import { ReactNode, RefObject } from 'react';
import Link from 'next/link';
import AccentRule from '@/components/ui/AccentRule';

interface WizardFrameProps {
  title: string;
  intro: string;
  steps: string[];
  stepTitles: string[];
  step: number;
  error: string;
  loading: boolean;
  reviewedOnce: boolean;
  topRef: RefObject<HTMLDivElement | null>;
  onBack: () => void;
  onNext: () => void;
  onSubmit: () => void;
  children: ReactNode;
}

/** The dark header with progress bars, the step title, the error box and the back / continue buttons. */
export default function WizardFrame({
  title, intro, steps, stepTitles, step, error, loading, reviewedOnce, topRef, onBack, onNext, onSubmit, children,
}: WizardFrameProps) {
  const lastStep = steps.length - 1;
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-100 via-slate-50 to-slate-100 px-4 py-7 sm:py-12">
      <div className="mx-auto max-w-3xl" ref={topRef}>
        <Link href="/" className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 transition hover:text-brand-deep focus:outline-none focus:ring-2 focus:ring-focus">
          <span aria-hidden="true">←</span> Pagina principală
        </Link>

        <section className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-300/50">
          <header className="bg-slate-950 px-6 py-7 text-white sm:px-10 sm:py-9">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-200">Cerere online · fără cont</p>
            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
            <AccentRule className="mt-4" />
            <p className="mt-3 max-w-xl leading-6 text-slate-300">{intro}</p>
            <ol className="mt-8 grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
              aria-label={`Pasul ${step + 1} din ${steps.length}`}>
              {steps.map((label, index) => (
                <li key={label} aria-current={index === step ? 'step' : undefined}>
                  <div className={`h-1.5 rounded-full ${index <= step ? 'wizard-progress' : 'bg-slate-700'}`} />
                  <p className={`mt-2 hidden text-sm sm:block ${index <= step ? 'font-semibold text-white' : 'text-slate-400'}`}>
                    {index + 1}. {label}
                  </p>
                </li>
              ))}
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
                  <Link href="/" className="inline-flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">
                    Renunță
                  </Link>
                )}
                <button type="submit" disabled={loading}
                  className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep focus:outline-none focus:ring-4 focus:ring-brand-200 disabled:cursor-wait disabled:bg-brand-300">
                  {step === lastStep
                    ? (loading ? 'Se trimite cererea…' : 'Trimite cererea')
                    : reviewedOnce ? 'Salvează și revino la verificare →' : 'Continuă →'}
                </button>
              </div>
            </form>
          </div>
        </section>
        <p className="mx-auto mt-5 max-w-2xl px-2 text-center text-xs leading-5 text-slate-500">
          Dacă ai nevoie de ajutor la completare, roagă pe cineva din familie sau contactează secretariatul bisericii.
        </p>
      </div>
    </main>
  );
}

/** The thank-you card shown once the request was sent. */
export function WizardSuccess({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 sm:py-16">
      <section className="w-full max-w-xl rounded-3xl bg-white p-7 text-center shadow-xl shadow-slate-200/70 sm:p-10">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700" aria-hidden="true">✓</div>
        <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-emerald-700">Cerere trimisă</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {children}
        <Link href="/" className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-deep focus:outline-none focus:ring-4 focus:ring-brand-200">
          Înapoi la pagina principală
        </Link>
      </section>
    </main>
  );
}
