'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Step navigation shared by the public wizards: validates before moving on, scrolls back to the top on every
 * step or error, and once the review was reached, "Continuă" after an edit goes straight back there.
 */
export function useWizard(stepCount: number, validateStep: (step: number) => string | null) {
  const lastStep = stepCount - 1;
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [reviewedOnce, setReviewedOnce] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [step, error]);

  const goTo = (target: number) => {
    setError('');
    setStep(target);
  };

  const next = () => {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    const target = reviewedOnce ? lastStep : step + 1;
    if (target === lastStep) setReviewedOnce(true);
    goTo(target);
  };

  /** Before sending: jumps to the first step that still has a problem and shows it; true when all is fine. */
  const validateAll = (): boolean => {
    for (let index = 0; index < stepCount; index++) {
      const problem = validateStep(index);
      if (problem) {
        setStep(index);
        setError(problem);
        return false;
      }
    }
    setError('');
    return true;
  };

  return { step, lastStep, error, setError, reviewedOnce, topRef, goTo, next, validateAll };
}
