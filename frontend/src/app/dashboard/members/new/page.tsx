'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';
import { familyApi, FamilyStats } from '@/lib/familyApi';
import {
  emptyMemberForm, formToPayload, MemberForm, normalizePhoneInForm, validateMemberSection,
} from '@/lib/memberForm';
import { useWizard } from '@/components/public/wizard/useWizard';
import DashboardWizardFrame from '@/components/members/form/DashboardWizardFrame';
import PersonalSection from '@/components/members/form/PersonalSection';
import ContactSection from '@/components/members/form/ContactSection';
import AddressSection from '@/components/members/form/AddressSection';
import ChurchSection from '@/components/members/form/ChurchSection';
import MemberReview from '@/components/members/form/MemberReview';
import MemberTypeChoice, { NewPersonType } from '@/components/members/add/MemberTypeChoice';
import DependentStep from '@/components/members/add/DependentStep';

const DEPENDENT_STEPS = ['Tip', 'Date'];
const DEPENDENT_TITLES = ['Pe cine adaugi?', 'Datele aparținătorului'];
const MEMBER_STEPS = ['Tip', 'Date personale', 'Contact și adresă', 'Biserică', 'Verificare'];
const MEMBER_TITLES = ['Pe cine adaugi?', 'Date personale', 'Contact și adresă', 'Biserică', 'Verifică datele'];

function typeFromQuery(value: string | null): NewPersonType | null {
  return value === 'dependent' || value === 'member' ? value : null;
}

function NewMemberWizard() {
  const router = useRouter();
  const presetType = typeFromQuery(useSearchParams().get('type'));
  const [type, setType] = useState<NewPersonType | null>(presetType);
  const [form, setForm] = useState<MemberForm>(() => emptyMemberForm(presetType !== 'dependent'));
  const [isChild, setIsChild] = useState(false);
  const [family, setFamily] = useState<FamilyStats | null>(null);
  const [saving, setSaving] = useState(false);
  const [maxVisited, setMaxVisited] = useState(presetType ? 1 : 0);
  // Set once the family endpoint created the child: a retry after a failed contact update must not create it again
  const createdChildId = useRef<number | null>(null);

  const steps = type === 'dependent' ? DEPENDENT_STEPS : MEMBER_STEPS;
  const titles = type === 'dependent' ? DEPENDENT_TITLES : MEMBER_TITLES;

  const validateStep = (index: number): string | null => {
    if (index === 0) return type ? null : 'Alege pe cine adaugi.';
    if (type === 'dependent') {
      const problem = validateMemberSection('personal', form) ?? validateMemberSection('contact', form);
      if (problem) return problem;
      if (isChild && !family) return 'Alege familia sau debifează „Este copilul unei familii din biserică?”.';
      return null;
    }
    if (index === 1) return validateMemberSection('personal', form);
    if (index === 2) return validateMemberSection('contact', form);
    return null;
  };

  const wizard = useWizard(steps.length, validateStep);
  const { step, goTo, setError } = wizard;

  useEffect(() => {
    if (presetType) goTo(1);
    // Only once, for the type given in the link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => setMaxVisited(previous => Math.max(previous, step)), [step]);

  const change = (patch: Partial<MemberForm>) => setForm(previous => ({ ...previous, ...patch }));

  const choose = (chosen: NewPersonType) => {
    setType(chosen);
    change({ is_registered_member: chosen === 'member' });
    if (chosen !== type) setMaxVisited(1);
    goTo(1);
  };

  const saveDependent = async (ready: MemberForm): Promise<number> => {
    if (isChild && family) {
      if (createdChildId.current === null) {
        const response = await familyApi.addDependent(family.id, {
          first_name: ready.first_name.trim(),
          last_name: ready.last_name.trim(),
          birth_date: ready.birth_date,
          gender: ready.gender as 'M' | 'F',
        });
        createdChildId.current = Number(response.data?.id);
      }
      const id = createdChildId.current;
      const contact = formToPayload(ready, ['contact']);
      if (Object.keys(contact).length > 0) await memberApi.update(id, contact);
      return id;
    }
    const response = await memberApi.create({
      ...formToPayload({ ...ready, marital_status: 'S' }, ['personal', 'contact']),
      is_registered_member: false,
    });
    return Number(response.data?.id);
  };

  const saveMember = async (ready: MemberForm): Promise<number> => {
    const response = await memberApi.create({
      ...formToPayload(ready, ['personal', 'contact', 'address', 'church']),
      is_registered_member: true,
    });
    return Number(response.data?.id);
  };

  const save = async () => {
    if (!wizard.validateAll()) return;
    const ready = normalizePhoneInForm(form);
    setForm(ready);
    setSaving(true);
    try {
      const id = type === 'dependent' ? await saveDependent(ready) : await saveMember(ready);
      router.push(`/dashboard/members/${id}`);
    } catch (error) {
      setError(error instanceof Error && error.message ? error.message : 'Nu am putut salva. Încearcă din nou.');
      setSaving(false);
    }
  };

  return (
    <DashboardWizardFrame
      eyebrow="Membri · adăugare"
      title="Adaugă o persoană"
      intro="Alege întâi dacă adaugi un aparținător sau un membru înregistrat. Pentru aparținător sunt de ajuns datele de bază."
      backHref="/dashboard/members"
      backLabel="Membri"
      steps={steps}
      stepTitles={titles}
      step={step}
      maxVisited={maxVisited}
      error={wizard.error}
      loading={saving}
      submitLabel={type === 'dependent' ? 'Salvează aparținătorul' : 'Salvează membrul'}
      loadingLabel="Se salvează…"
      reviewedOnce={type === 'member' && wizard.reviewedOnce}
      topRef={wizard.topRef}
      onBack={() => goTo(step - 1)}
      onNext={wizard.next}
      onSubmit={save}
      onJump={goTo}
    >
      {step === 0 && <MemberTypeChoice value={type} onChoose={choose} />}

      {step === 1 && type === 'dependent' && (
        <DependentStep form={form} onChange={change} idPrefix="new" isChild={isChild} onIsChildChange={setIsChild}
          family={family} onFamilyChange={setFamily} />
      )}

      {type === 'member' && step === 1 && <PersonalSection form={form} onChange={change} idPrefix="new" />}
      {type === 'member' && step === 2 && (
        <div className="space-y-8">
          <ContactSection form={form} onChange={change} idPrefix="new" />
          <div>
            <h3 className="mb-4 text-lg font-semibold text-slate-900">Adresă</h3>
            <AddressSection form={form} onChange={change} idPrefix="new" />
          </div>
        </div>
      )}
      {type === 'member' && step === 3 && <ChurchSection form={form} onChange={change} idPrefix="new" />}
      {type === 'member' && step === 4 && (
        <MemberReview
          form={form}
          onEdit={goTo}
          groups={[
            { section: 'personal', title: 'Date personale', step: 1 },
            { section: 'contact', title: 'Contact', step: 2 },
            { section: 'address', title: 'Adresă', step: 2 },
            { section: 'church', title: 'Biserică', step: 3 },
          ]}
        />
      )}
    </DashboardWizardFrame>
  );
}

export default function NewMemberPage() {
  return (
    <Suspense fallback={null}>
      <NewMemberWizard />
    </Suspense>
  );
}
