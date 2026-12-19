'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { memberMapHref } from '@/lib/communityMap';
import type { Member } from '@/types';
import type { MemberSection } from '@/lib/memberForm';
import SectionCard, { Field } from './SectionCard';
import ContactField from './ContactField';
import { MARITAL_OPTIONS, METHOD_OPTIONS, optionLabel } from '../form/labels';
import { calendarDay, formatDay } from '@/lib/memberStatusChange';
import { calculateAge } from '@/lib/dateUtils';

interface MemberDataCardsProps {
  member: Member;
  canOpenMap?: boolean;
  /** Given only to people who may edit: opens the modal for one section */
  onEdit?: (section: MemberSection) => void;
}

const formatDate = (date: string | null | undefined) => formatDay(date ? String(date) : null);

/** Empty values are left out instead of showing "N/A" */
const orNA = (value: string | number | null | undefined) => (value === null || value === undefined || value === '' ? null : value);

function birthWithAge(date: string | null | undefined): string {
  const day = formatDate(date);
  const age = calculateAge(calendarDay(date ? String(date) : null) || null);
  return day && age !== null ? `${day} (${age} ani)` : day;
}

const Empty = () => <p className="text-slate-500">Necompletat.</p>;

/** The member's data, one card per section; each card can open its own edit modal */
export default function MemberDataCards({ member, onEdit, canOpenMap }: MemberDataCardsProps) {
  const edit = (section: MemberSection) => (onEdit ? () => onEdit(section) : undefined);
  const showSpouse = member.marital_status === 'M' && (member.spouse_name || member.spouse_religion);
  return (
    <>
      <SectionCard title="Informații Personale" onEdit={edit('personal')}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Prenume" value={member.first_name} />
          <Field label="Nume" value={member.last_name} />
          <Field label="Data Nașterii" value={birthWithAge(member.birth_date)} />
          <Field label="Gen" value={member.gender === 'M' ? 'Masculin' : 'Feminin'} />
          <Field label="Stare Civilă" value={optionLabel(MARITAL_OPTIONS, member.marital_status) || member.marital_status} />
        </div>
      </SectionCard>

      <SectionCard title="Contact" onEdit={edit('contact')}>
        {/* One column on phones: an e-mail address rarely fits in half a card */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ContactField kind="email" value={member.email} />
          <ContactField kind="phone" value={member.phone_number} />
        </div>
        {!member.email && !member.phone_number && <Empty />}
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
        {!member.address_city && !member.address_street && <Empty />}
        {canOpenMap && <Link href={memberMapHref(member.id)} prefetch={false}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold text-brand-ink hover:bg-ground">
          <MapPin size={17}/> Vezi pe hartă
        </Link>}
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
export function MemberNotesCard({ member, onEdit, canOpenMap }: MemberDataCardsProps) {
  if (!member.notes && !onEdit) return null;
  return (
    <SectionCard title="Note" onEdit={onEdit ? () => onEdit('notes') : undefined}>
      {member.notes
        ? <p className="text-slate-700 whitespace-pre-wrap break-words">{member.notes}</p>
        : <p className="text-slate-500">Nicio notă.</p>}
    </SectionCard>
  );
}
