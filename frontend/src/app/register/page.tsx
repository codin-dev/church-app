'use client';

import { useEffect, useState } from 'react';
import { useChurchIdentityState } from '@/hooks/useChurchIdentity';
import { publicApi } from '@/lib/publicApi';
import WizardFrame, { WizardSuccess } from '@/components/public/wizard/WizardFrame';
import { useWizard } from '@/components/public/wizard/useWizard';
import {
  RegistrationForm, initialForm, steps, stepTitles, toRegistrationPayload, validateStep,
} from '@/components/public/registration/registrationForm';
import { BaptismStep, ContactStep, PersonStep } from '@/components/public/registration/PersonalSteps';
import FamilyStep from '@/components/public/registration/FamilyStep';
import { untickIfListChanged } from '@/components/public/registration/agreement';
import AgreementStep from '@/components/public/registration/AgreementStep';
import ReviewStep from '@/components/public/registration/ReviewStep';
import { clearDraft, draftStore, loadDraft, saveDraft } from '@/components/public/registration/registrationDraft';

export default function RegisterPage() {
  const [form, setForm] = useState<RegistrationForm>(initialForm);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [draftRead, setDraftRead] = useState(false);
  const { identity, loaded, failed } = useChurchIdentityState();
  const wizard = useWizard(steps.length, index => validateStep(index, form, { loaded, failed, commitments: identity.commitments }));
  const { step, lastStep, setError, goTo } = wizard;

  // The draft kept in this tab (never the ticks), so the reload the server asks for after a changed list loses nothing
  useEffect(() => {
    setForm(previous => loadDraft(draftStore(), previous));
    setDraftRead(true);
  }, []);
  useEffect(() => {
    if (draftRead && !success) saveDraft(draftStore(), form, initialForm());
  }, [form, draftRead, success]);

  // A refreshed list takes back a tick made on the old one
  useEffect(() => {
    setForm(previous => {
      const patch = untickIfListChanged(previous, identity.commitments);
      return patch ? { ...previous, ...patch } : previous;
    });
  }, [identity.commitments]);

  const update = (patch: Partial<RegistrationForm>) => {
    setError('');
    setForm(previous => ({ ...previous, ...patch }));
  };

  const submit = async () => {
    if (!wizard.validateAll()) return;
    setLoading(true);
    try {
      const response = await publicApi.submitRegistration(toRegistrationPayload(form, identity.commitments));
      if (!response.success) throw new Error(response.message || 'Cererea nu a putut fi trimisă. Încercați din nou.');
      clearDraft(draftStore());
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
          Cererea ta de membru a ajuns la biserică. Te vom contacta în curând.
        </p>
        <p className="mt-3 text-slate-500">Cererea nu creează un cont pe site-ul bisericii.</p>
      </WizardSuccess>
    );
  }

  return (
    <WizardFrame title="Cerere de membru"
      intro="Completează câțiva pași simpli. Durează cam 5 minute și poți reveni oricând la un pas anterior."
      steps={steps} stepTitles={stepTitles} step={step} error={wizard.error} loading={loading}
      reviewedOnce={wizard.reviewedOnce} topRef={wizard.topRef}
      onBack={() => goTo(step - 1)} onNext={wizard.next} onSubmit={() => void submit()}>
      {step === 0 && <PersonStep form={form} update={update} />}
      {step === 1 && <ContactStep form={form} update={update} />}
      {step === 2 && <FamilyStep form={form} update={update} />}
      {step === 3 && <BaptismStep form={form} update={update} />}
      {step === 4 && <AgreementStep form={form} update={update} />}
      {step === lastStep && <ReviewStep form={form} update={update} goTo={goTo} />}
    </WizardFrame>
  );
}
