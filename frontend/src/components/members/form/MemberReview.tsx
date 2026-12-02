'use client';

import type { MemberForm, MemberSection } from '@/lib/memberForm';
import { GENDER_OPTIONS, MARITAL_OPTIONS, METHOD_OPTIONS, optionLabel } from './labels';

interface ReviewGroup {
  section: MemberSection;
  title: string;
  step: number;
}

interface MemberReviewProps {
  form: MemberForm;
  groups: ReviewGroup[];
  onEdit: (step: number) => void;
}

function formatDay(value: string): string {
  if (!value) return '';
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

/** The label / value rows of one section, as the review shows them */
function rowsFor(section: MemberSection, form: MemberForm): [string, string][] {
  switch (section) {
    case 'personal': {
      const rows: [string, string][] = [
        ['Nume', `${form.last_name} ${form.first_name}`.trim()],
        ['Data nașterii', formatDay(form.birth_date)],
        ['Gen', optionLabel(GENDER_OPTIONS, form.gender)],
        ['Stare civilă', optionLabel(MARITAL_OPTIONS, form.marital_status)],
      ];
      if (form.marital_status === 'M') rows.push(['Soț/Soție', [form.spouse_name, form.spouse_religion].filter(Boolean).join(', ')]);
      return rows;
    }
    case 'contact':
      return [['Email', form.email], ['Telefon', form.phone_number]];
    case 'address': {
      const parts = [
        form.address_street && `Str. ${form.address_street}`,
        form.address_street_no && `nr. ${form.address_street_no}`,
        form.address_block_no && `bl. ${form.address_block_no}`,
        form.address_stairway && `sc. ${form.address_stairway}`,
        form.address_floor && `et. ${form.address_floor}`,
        form.address_appartment_no && `ap. ${form.address_appartment_no}`,
      ].filter(Boolean);
      return [['Oraș', form.address_city], ['Adresă', parts.join(', ')]];
    }
    case 'church': {
      const rows: [string, string][] = [];
      if (form.is_registered_member) {
        rows.push(['Membru din', formatDay(form.member_since)]);
        if (form.member_since) rows.push(['Metoda de intrare', optionLabel(METHOD_OPTIONS, form.member_method)]);
      }
      rows.push(['Data botezului', formatDay(form.baptism_date)], ['Biserica botezului', form.baptism_church], ['Botezat de', form.baptised_by]);
      return rows;
    }
    case 'notes':
      return [['Note', form.notes]];
  }
}

/** Read-only summary before saving, one group per section with a link back to its step */
export default function MemberReview({ form, groups, onEdit }: MemberReviewProps) {
  return (
    <div className="space-y-4">
      {groups.map(group => (
        <section key={group.section} className="rounded-2xl border border-slate-200 p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-bold text-slate-900">{group.title}</h3>
            <button type="button" onClick={() => onEdit(group.step)}
              className="min-h-11 rounded-lg px-3 text-sm font-semibold text-brand-ink hover:bg-brand-50">
              Modifică
            </button>
          </div>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            {rowsFor(group.section, form).map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-slate-500">{label}</dt>
                <dd className="whitespace-pre-line font-medium text-slate-900">{value || '—'}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
