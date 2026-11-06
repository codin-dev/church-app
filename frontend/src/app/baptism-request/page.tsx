'use client';

import { useState } from 'react';
import ModuleGate from '@/components/ModuleGate';
import { publicApi } from '@/lib/publicApi';
import WizardFrame, { WizardSuccess } from '@/components/public/wizard/WizardFrame';
import { useWizard } from '@/components/public/wizard/useWizard';
import {
  BaptismRequestForm, initialForm, steps, stepTitles, toBaptismRequestPayload, validateStep,
} from '@/components/public/baptism-request/baptismRequestForm';
import { ContactStep, PersonStep, PreparationStep, ReviewStep } from '@/components/public/baptism-request/BaptismRequestSteps';

export default function BaptismRequestPage() {
  return (
    <ModuleGate module="baptism_requests" isPublic>
      <BaptismRequestWizard />
    </ModuleGate>
  );
}

function BaptismRequestWizard() {
  const [form, setForm] = useState<BaptismRequestForm>(initialForm);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const wizard = useWizard(steps.length, index => validateStep(index, form));
  const { step, lastStep, setError, goTo } = wizard;

  const update = (patch: Partial<BaptismRequestForm>) => {
    setError('');
    setForm(previous => ({ ...previous, ...patch }));
  };

  const submit = async () => {
    if (!wizard.validateAll()) return;
    setLoading(true);
    try {
      const response = await publicApi.submitBaptismRequest(toBaptismRequestPayload(form));
      if (!response.success) throw new Error(response.message || 'Cererea nu a putut fi trimisă. Încercați din nou.');
      setSuccess(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Cererea nu a putut fi trimisă. Încercați din nou.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <WizardSuccess title={`Mulțumim, ${form.firstName.trim()}!`}>
        <p className="mt-4 text-lg leading-7 text-slate-600">
          Cererea ta de botez a ajuns la biserică. Te vom suna în curând ca să stabilim cursurile de pregătire și data botezului.
        </p>
        <p className="mt-3 text-slate-500">Cererea nu creează un cont pe site-ul bisericii.</p>
      </WizardSuccess>
    );
  }

  return (
    <WizardFrame title="Cerere pentru botezul în apă"
      intro="Completează câțiva pași simpli. Durează cam 3 minute și poți reveni oricând la un pas anterior."
      steps={steps} stepTitles={stepTitles} step={step} error={wizard.error} loading={loading}
      reviewedOnce={wizard.reviewedOnce} topRef={wizard.topRef}
      onBack={() => goTo(step - 1)} onNext={wizard.next} onSubmit={() => void submit()}>
      {step === 0 && <PersonStep form={form} update={update} />}
      {step === 1 && <ContactStep form={form} update={update} />}
      {step === 2 && <PreparationStep form={form} update={update} />}
      {step === lastStep && <ReviewStep form={form} update={update} goTo={goTo} />}
    </WizardFrame>
  );
}
