'use client';

import { useState } from 'react';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { LEGAL_ACKNOWLEDGEMENT_TEXT } from '@/lib/setupSteps';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { useStepRunner } from './useStepRunner';

const linkClass = 'font-semibold text-brand-ink underline underline-offset-4';

/** The legal texts. The confirmation is required; the backend keeps it and will not finish without it. */
export default function DocumentsStep({ steps, onNavigate, onFinish, preview }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('documents', onNavigate);
  const [confirmed, setConfirmed] = useState(steps.documents === 'done');

  function onContinue() {
    void run(async () => {
      if (!confirmed) {
        setError('Bifează confirmarea ca să poți merge mai departe.');
        return;
      }
      const acknowledged = await setupAdminApi.acknowledgeLegal();
      if (!acknowledged.ok) {
        setError(acknowledged.message || 'Confirmarea nu a putut fi salvată. Încearcă din nou.');
        return;
      }
      const marked = await setupAdminApi.setStep('documents', 'done');
      if (!marked.ok) {
        setError(marked.message || 'Pasul nu a putut fi salvat. Încearcă din nou.');
        return;
      }
      await onFinish();
    });
  }

  return (
    <SetupShell step="documents" steps={steps} onContinue={onContinue} onBack={() => void onNavigate('back')} preview={preview} busy={busy}>
      <div className="space-y-5 text-lg text-stone-700">
        <p>Aplicația vine cu o politică de confidențialitate și cu termenii de folosire, scrise ca punct de pornire. Citește-le înainte de a deschide aplicația membrilor.</p>
        <ul className="space-y-2">
          <li><a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className={linkClass}>Politica de confidențialitate (se deschide într-o pagină nouă)</a></li>
          <li><a href="/terms-of-service" target="_blank" rel="noopener noreferrer" className={linkClass}>Termenii de folosire (se deschide într-o pagină nouă)</a></li>
        </ul>
        <p className="text-base text-stone-600">Textele se pot schimba oricând din Setări, la Documente legale.</p>
        <StepAlert message={error} />
        <div className="flex min-h-12 items-start gap-3 rounded-2xl border border-stone-300 p-4">
          <input id="legal-confirmation" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-brand" aria-invalid={error && !confirmed ? true : undefined} />
          <label htmlFor="legal-confirmation" className="cursor-pointer font-semibold text-stone-900">{LEGAL_ACKNOWLEDGEMENT_TEXT}</label>
        </div>
      </div>
    </SetupShell>
  );
}
