'use client';

import type { Member } from '@/types';
import type { MemberSection } from '@/lib/memberForm';
import SectionCard, { Field } from './SectionCard';
import { MARITAL_OPTIONS, METHOD_OPTIONS, optionLabel } from '../form/labels';

interface MemberDataCardsProps {
  member: Member;
  /** Given only to people who may edit: opens the modal for one section */
  onEdit?: (section: MemberSection) => void;
}

function formatDate(date: string | null | undefined): string {
  if (!date) return 'N/A';
  return new Date(date).toLocaleDateString('ro-RO');
}

const orNA = (value: string | number | null | undefined) => (value === null || value === undefined || value === '' ? 'N/A' : value);

/** The member's data, one card per section; each card can open its own edit modal */
export default function MemberDataCards({ member, onEdit }: MemberDataCardsProps) {
  const edit = (section: MemberSection) => (onEdit ? () => onEdit(section) : undefined);
  const showSpouse = member.marital_status === 'M' && (member.spouse_name || member.spouse_religion);
  return (
    <>
      <SectionCard title="Informații Personale" onEdit={edit('personal')}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Prenume" value={member.first_name} />
          <Field label="Nume" value={member.last_name} />
          <Field label="Data Nașterii" value={formatDate(member.birth_date)} />
          <Field label="Gen" value={member.gender === 'M' ? 'Masculin' : 'Feminin'} />
          <Field label="Stare Civilă" value={optionLabel(MARITAL_OPTIONS, member.marital_status) || member.marital_status} />
        </div>
      </SectionCard>

      <SectionCard title="Contact" onEdit={edit('contact')}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Email" value={orNA(member.email)} />
          <Field label="Telefon" value={orNA(member.phone_number)} />
        </div>
      </SectionCard>

      <SectionCard title="Adresă" onEdit={edit('address')}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Oraș" value={orNA(member.address_city)} />
          <Field label="Stradă" value={orNA(member.address_street)} />
          <Field label="Număr" value={orNA(member.address_street_no)} />
          <Field label="Bloc" value={orNA(member.address_block_no)} />
          <Field label="Scară" value={orNA(member.address_stairway)} />
          <Field label="Etaj" value={orNA(member.address_floor)} />
          <Field label="Apartament" value={orNA(member.address_appartment_no)} />
        </div>
      </SectionCard>

      <SectionCard title="Informații Biserică" onEdit={edit('church')}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Data Botezului" value={formatDate(member.baptism_date)} />
          <Field label="Biserica Botezului" value={orNA(member.baptism_church)} />
          <Field label="Botezat De" value={orNA(member.baptised_by)} />
          <Field label="Membru Din" value={formatDate(member.member_since)} />
          <Field label="Metoda Intrare" value={orNA(optionLabel(METHOD_OPTIONS, member.member_method ?? ''))} />
        </div>
      </SectionCard>

      {showSpouse && (
        <SectionCard title="Informații Soț/Soție">
          <div className="grid grid-cols-2 gap-4">
            {member.spouse_name && <Field label="Nume Soț/Soție" value={member.spouse_name} />}
            {member.spouse_religion && <Field label="Religia Soț/Soție" value={member.spouse_religion} />}
          </div>
          {onEdit && <p className="mt-3 text-sm text-slate-500">Se modifică din „Informații Personale”.</p>}
        </SectionCard>
      )}
    </>
  );
}

/** The notes card: always there for people who may edit (so a first note can be added), otherwise only with notes */
export function MemberNotesCard({ member, onEdit }: MemberDataCardsProps) {
  if (!member.notes && !onEdit) return null;
  return (
    <SectionCard title="Note" onEdit={onEdit ? () => onEdit('notes') : undefined}>
      {member.notes
        ? <p className="text-slate-700 whitespace-pre-wrap">{member.notes}</p>
        : <p className="text-slate-500">Nicio notă.</p>}
    </SectionCard>
  );
}
