'use client';

import { RegistrationForm, formatDateParts, labelClass, inputClass, maritalStatusLabels } from './registrationForm';
import type { StepProps } from './PersonalSteps';
import { ReviewCard, type ReviewRow as Row } from './FormControls';
import { useChurchIdentity } from '@/hooks/useChurchIdentity';

function addressOf(form: RegistrationForm): string {
  return [
    form.street && `Str. ${form.street}`,
    form.streetNo && `nr. ${form.streetNo}`,
    form.blockNo && `bl. ${form.blockNo}`,
    form.stairway && `sc. ${form.stairway}`,
    form.floor && `et. ${form.floor}`,
    form.apartmentNo && `ap. ${form.apartmentNo}`,
    form.city,
  ].filter(Boolean).join(', ');
}

export default function ReviewStep({ form, update, goTo }: StepProps & { goTo: (step: number) => void }) {
  const married = form.maritalStatus === 'M';
  const { commitments } = useChurchIdentity();
  return (
    <div className="space-y-4">
      <p className="mb-2 leading-6 text-slate-600">Uită-te peste date. Dacă ceva nu e corect, apasă „Modifică”.</p>
      <ReviewCard title="Despre tine" onEdit={() => goTo(0)} rows={[
        ['Nume și prenume', `${form.lastName} ${form.firstName}`.trim()],
        ['Data nașterii', formatDateParts(form.birthDate)],
        ['Gen', form.gender === 'M' ? 'Bărbat' : form.gender === 'F' ? 'Femeie' : ''],
      ]} />
      <ReviewCard title="Contact și adresă" onEdit={() => goTo(1)} rows={[
        ['Telefon mobil', form.phone],
        ['Email', form.email],
        ['Adresa', addressOf(form)],
      ]} />
      <ReviewCard title="Familie" onEdit={() => goTo(2)} rows={[
        ['Stare civilă', form.maritalStatus ? maritalStatusLabels[form.maritalStatus] : ''],
        ...(married ? [['Soț / soție', form.spouseName], ['Apartenența religioasă', form.spouseReligion]] as Row[] : []),
        ['Copii', form.children.length
          ? form.children.map(child => `${child.lastName} ${child.firstName} (${child.gender === 'F' ? 'fată' : 'băiat'}, ${formatDateParts(child.birthDate)})`).join('; ')
          : 'Niciun copil adăugat'],
      ]} />
      <ReviewCard title="Botez" onEdit={() => goTo(3)} rows={[
        ['Data botezului', formatDateParts(form.baptismDate)],
        ['Botezat(ă) de', form.baptisedBy],
        ['În biserica', form.baptismChurch],
      ]} />
      <ReviewCard title="Angajament și acord" onEdit={() => goTo(4)} rows={[
        ...(commitments.length > 0 ? [['Angajament', form.commitmentsAccepted ? 'Da ✓' : '']] as Row[] : []),
        ['Consimțământ', form.consentAccepted ? 'Da ✓' : ''],
      ]} />

      <div className="pt-3">
        <label htmlFor="register-notes" className={labelClass}>Vrei să ne mai spui ceva? (opțional)</label>
        <textarea id="register-notes" rows={3} maxLength={2000} value={form.notes} onChange={event => update({ notes: event.target.value })}
          className={inputClass} placeholder="ex. de unde ai venit, dacă ai fost membru în altă biserică…" />
      </div>
    </div>
  );
}
