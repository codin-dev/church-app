'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';
import { ministryRolesApi, MinistryRole } from '@/lib/api/ministryRoles';
import { useAuth } from '@/contexts/AuthContext';
import {
  formToPayload, MemberForm, memberToForm, normalizePhoneInForm, validateMemberSection,
} from '@/lib/memberForm';
import { useWizard } from '@/components/public/wizard/useWizard';
import DashboardWizardFrame from '@/components/members/form/DashboardWizardFrame';
import PersonalSection from '@/components/members/form/PersonalSection';
import ContactSection from '@/components/members/form/ContactSection';
import AddressSection from '@/components/members/form/AddressSection';
import ChurchSection from '@/components/members/form/ChurchSection';
import MemberReview from '@/components/members/form/MemberReview';
import NotesAndMinistryStep from '@/components/members/edit/NotesAndMinistryStep';

const STEPS = ['Date personale', 'Contact și adresă', 'Biserică', 'Note și slujire', 'Verificare'];
const TITLES = ['Date personale', 'Contact și adresă', 'Biserică', 'Note și slujire', 'Verifică modificările'];
const LAST_STEP = STEPS.length - 1;

export default function EditMemberPage() {
  const params = useParams();
  const router = useRouter();
  const memberId = Number(params.id);
  const { user } = useAuth();
  // Account roles are managed in "Utilizatori și acces", which only admins see.
  const isAdmin = user?.roles.includes('admin') ?? false;

  const [form, setForm] = useState<MemberForm | null>(null);
  // As loaded, so that emptied fields are sent as cleared
  const [original, setOriginal] = useState<MemberForm | null>(null);
  const [fullName, setFullName] = useState('');
  const [userId, setUserId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ministryRoles, setMinistryRoles] = useState<MinistryRole[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<Set<number>>(new Set());

  const validateStep = (index: number): string | null => {
    if (!form) return null;
    if (index === 0) return validateMemberSection('personal', form);
    if (index === 1) return validateMemberSection('contact', form);
    return null;
  };
  const wizard = useWizard(STEPS.length, validateStep);

  useEffect(() => {
    memberApi.getById(memberId)
      .then(response => {
        if (!response.data) throw new Error();
        setForm(memberToForm(response.data));
        setOriginal(memberToForm(response.data));
        setFullName(response.data.full_name);
        setUserId(response.data.user_id ?? null);
        if (response.data.gender === 'M') {
          ministryRolesApi.getMemberRoles(memberId)
            .then(roles => setSelectedRoleIds(new Set((roles.data ?? []).map(role => role.id))))
            .catch(() => undefined);
        }
      })
      .catch(() => setLoadError('Nu am putut încărca datele membrului.'));
    ministryRolesApi.getAll()
      .then(response => setMinistryRoles(response.data ?? []))
      .catch(() => undefined);
  }, [memberId]);

  if (loadError) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{loadError}</p>;
  if (!form) return <p className="p-6 text-slate-600">Se încarcă…</p>;

  const change = (patch: Partial<MemberForm>) => setForm(previous => (previous ? { ...previous, ...patch } : previous));

  const toggleRole = (roleId: number) => setSelectedRoleIds(previous => {
    const next = new Set(previous);
    if (next.has(roleId)) next.delete(roleId); else next.add(roleId);
    return next;
  });

  const save = async () => {
    if (!wizard.validateAll()) return;
    const ready = normalizePhoneInForm(form);
    setForm(ready);
    setSaving(true);
    try {
      await memberApi.update(memberId, formToPayload(ready, ['personal', 'contact', 'address', 'church', 'notes'], original ?? undefined));
      if (ready.gender === 'M') await ministryRolesApi.setMemberRoles(memberId, Array.from(selectedRoleIds));
      router.push(`/dashboard/members/${memberId}`);
    } catch (error) {
      wizard.setError(error instanceof Error && error.message ? error.message : 'Nu am putut salva. Încearcă din nou.');
      setSaving(false);
    }
  };

  const step = wizard.step;
  return (
    <DashboardWizardFrame
      eyebrow="Membri · editare"
      title={fullName}
      intro="Treci prin pași sau sari direct la pasul care te interesează. Modificările se salvează la final."
      backHref={`/dashboard/members/${memberId}`}
      backLabel="Înapoi la membru"
      steps={STEPS}
      stepTitles={TITLES}
      step={step}
      maxVisited={LAST_STEP}
      error={wizard.error}
      loading={saving}
      submitLabel="Salvează modificările"
      loadingLabel="Se salvează…"
      reviewedOnce={wizard.reviewedOnce}
      topRef={wizard.topRef}
      onBack={() => wizard.goTo(step - 1)}
      onNext={wizard.next}
      onSubmit={save}
      onJump={wizard.goTo}
    >
      {step === 0 && <PersonalSection form={form} onChange={change} idPrefix="edit" />}
      {step === 1 && (
        <div className="space-y-8">
          <ContactSection form={form} onChange={change} idPrefix="edit" />
          <div>
            <h3 className="mb-4 text-lg font-semibold text-slate-900">Adresă</h3>
            <AddressSection form={form} onChange={change} idPrefix="edit" />
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="space-y-5">
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
            Tip: <strong>{form.is_registered_member ? 'Membru înregistrat' : 'Aparținător'}</strong>.
            {!form.is_registered_member && ' Îl poți înscrie ca membru din pagina lui, cu „Promovează la Membru Înregistrat”.'}
          </p>
          <ChurchSection form={form} onChange={change} idPrefix="edit" />
        </div>
      )}
      {step === 3 && (
        <NotesAndMinistryStep form={form} onChange={change} idPrefix="edit" ministryRoles={ministryRoles}
          selectedRoleIds={selectedRoleIds} onToggleRole={toggleRole} userId={userId} isAdmin={isAdmin} />
      )}
      {step === 4 && (
        <MemberReview
          form={form}
          onEdit={wizard.goTo}
          groups={[
            { section: 'personal', title: 'Date personale', step: 0 },
            { section: 'contact', title: 'Contact', step: 1 },
            { section: 'address', title: 'Adresă', step: 1 },
            { section: 'church', title: 'Biserică', step: 2 },
            { section: 'notes', title: 'Note', step: 3 },
          ]}
        />
      )}
    </DashboardWizardFrame>
  );
}
