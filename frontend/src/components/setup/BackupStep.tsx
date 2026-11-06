'use client';

import { useState } from 'react';
import { canSkip } from '@/lib/setup';
import { setupAdminApi, type BackupResult } from '@/lib/setupAdminApi';
import { BACKUP_KEEP_SAFE_TEXT, BACKUP_LOST_RESPONSE, BACKUP_SAME_SERVER_TEXT, backupFailureMessage, formatSize } from '@/lib/setupSteps';
import { actionButtonClass } from './Field';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { useStepRunner } from './useStepRunner';

/** One trial backup. A failure never blocks the wizard: "Sari peste" stays. */
export default function BackupStep({ steps, onNavigate, preview }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('backup', onNavigate);
  const [result, setResult] = useState<BackupResult | null>(null);
  const isDone = steps.backup === 'done';

  function makeBackup() {
    void run(async () => {
      setResult(null);
      try {
        const response = await setupAdminApi.runBackup();
        if (response.ok) setResult(response.data);
        else setError(backupFailureMessage(response.status, response.message));
      } catch {
        // The reply never came (or took too long): the copy may still have been made
        setError(BACKUP_LOST_RESPONSE);
      }
    });
  }

  return (
    <SetupShell
      step="backup" steps={steps} preview={preview} onBack={() => void onNavigate('back')} busy={busy}
      onContinue={() => void run(async () => { if (isDone && !result) await onNavigate('next'); else await advance('done'); })}
      onSkip={canSkip('backup') && !isDone ? () => void run(async () => { await advance('skipped'); }) : undefined} hideContinue={!result && !isDone}
    >
      <div className="space-y-5 text-lg text-stone-700">
        <p>Facem acum o copie de probă a datelor și a fișierelor încărcate, ca să știi că funcționează. Poate dura câteva minute.</p>
        <StepAlert message={error} />
        <button type="button" onClick={makeBackup} disabled={busy} className={actionButtonClass}>{busy ? 'Se face copia…' : result ? 'Fă încă o copie' : 'Fă o copie acum'}</button>
        {busy && <p role="status" className="text-base">Se face copia. Nu închide pagina și nu apăsa din nou.</p>}
        {result && (
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <p role="status" className="font-semibold">Copia a fost făcută: {result.file} ({formatSize(result.sizeBytes)}).</p>
            <p>{BACKUP_SAME_SERVER_TEXT}</p>
            <p>{BACKUP_KEEP_SAFE_TEXT}</p>
          </div>
        )}
        {!result && <p className="text-base text-stone-600">Poți sări peste acest pas, dar după ce termini configurarea copia o face doar cel care administrează serverul.</p>}
      </div>
    </SetupShell>
  );
}
