'use client';

import { useCallback, useRef, useState } from 'react';
import type { SetupStep, SetupStepState } from '@/lib/setup';
import { setupAdminApi } from '@/lib/setupAdminApi';

export const NETWORK_MESSAGE = 'Nu am putut vorbi cu serverul. Verifică dacă aplicația pornește și încearcă din nou.';

/**
 * What every step does around its own work: one job at a time (no double submit), a message for a failure,
 * and the move to the next step once the backend has the step as done or skipped.
 */
export function useStepRunner(step: SetupStep, onNavigate: (direction: 'back' | 'next') => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);

  const run = useCallback(async (job: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await job();
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, []);

  /** Saves the step's state, then leaves it. Returns false (with the message shown) when the backend refused. */
  const advance = useCallback(async (state: SetupStepState): Promise<boolean> => {
    const result = await setupAdminApi.setStep(step, state);
    if (!result.ok) {
      setError(result.message || 'Pasul nu a putut fi salvat. Încearcă din nou.');
      return false;
    }
    await onNavigate('next');
    return true;
  }, [step, onNavigate]);

  return { busy, error, setError, run, advance };
}
