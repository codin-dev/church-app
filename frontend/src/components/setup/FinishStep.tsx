'use client';

import { useState } from 'react';
import { SETUP_STEP_TEXT, splitSkipped } from '@/lib/setup';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { actionButtonClass, linkButtonClass } from './Field';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { useProxyManaged } from './ProxyManagedContext';
import { useStepRunner } from './useStepRunner';

const SERVER_NOTE = 'După ce termini configurarea, acestea nu se mai pot face din aplicație: le face cel care administrează serverul.';

/** The last page: what was left out, then the backend closes the setup. It names anything still missing. */
export default function FinishStep({ steps, onNavigate, preview }: StepProps) {
  const { busy, error, setError, run } = useStepRunner('documents', onNavigate);
  const [done, setDone] = useState(false);
  const proxyManaged = useProxyManaged();
  const { settings, server } = splitSkipped(steps, proxyManaged);

  function finish() {
    void run(async () => {
      const result = await setupAdminApi.complete();
      if (result.ok) setDone(true);
      else setError(result.message || 'Configurarea nu a putut fi încheiată. Încearcă din nou.');
    });
  }

  const leftOut = (
    <>
      {settings.length > 0 && (
        <div>
          <p>Lăsate pe mai târziu, de făcut din Setări:</p>
          <ul className="mt-2 list-disc space-y-1 pl-6">{settings.map(step => <li key={step}>{SETUP_STEP_TEXT[step].label}</li>)}</ul>
        </div>
      )}
      {server.length > 0 && (
        <div>
          <p>Lăsate pe mai târziu, de făcut de cel care administrează serverul:</p>
          <ul className="mt-2 list-disc space-y-1 pl-6">{server.map(step => <li key={step}>{SETUP_STEP_TEXT[step].label}</li>)}</ul>
          <p className="mt-2 text-base text-stone-600">{SERVER_NOTE}</p>
        </div>
      )}
    </>
  );

  if (done) {
    return (
      <SetupShell step="documents" steps={steps} preview={preview} closing heading="Gata, aplicația este pregătită" onContinue={() => undefined} hideContinue>
        <div className="space-y-5 text-lg text-stone-700">
          <p>Configurarea s-a încheiat. Poți începe să folosești aplicația.</p>
          {leftOut}
          <div className="flex flex-wrap gap-3">
            <a href="/dashboard" className={actionButtonClass}>Intră în aplicație</a>
            {settings.length > 0 && <a href="/dashboard/settings" className={linkButtonClass}>Mergi la Setări</a>}
          </div>
        </div>
      </SetupShell>
    );
  }

  return (
    <SetupShell step="documents" steps={steps} preview={preview} closing heading="Gata de pornire?" onContinue={finish} continueLabel="Termină configurarea" onBack={() => void onNavigate('back')} busy={busy}>
      <div className="space-y-5 text-lg text-stone-700">
        <StepAlert message={error} />
        {settings.length + server.length > 0 ? leftOut : <p>Ai parcurs toți pașii.</p>}
      </div>
    </SetupShell>
  );
}
