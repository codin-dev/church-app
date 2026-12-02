'use client';

import SelectField from './SelectField';
import TextField from './TextField';
import { gridClass } from './fieldStyles';
import { METHOD_OPTIONS } from './labels';
import type { SectionProps } from './types';
import { todayISO } from '@/lib/memberForm';

interface ChurchSectionProps extends SectionProps {
  /** When given and the person is a dependent, offers to open the promote dialog */
  onPromote?: () => void;
}

/** Membership (registered members only) and baptism */
export default function ChurchSection({ form, onChange, idPrefix, onPromote }: ChurchSectionProps) {
  const today = todayISO();
  return (
    <div className="space-y-5">
      {!form.is_registered_member && onPromote && (
        <div className="flex flex-col gap-3 rounded-2xl bg-brand-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-brand-ink">Este aparținător. Îl poți înscrie ca membru:</p>
          <button type="button" onClick={onPromote}
            className="min-h-11 rounded-xl border border-brand px-4 text-sm font-semibold text-brand-ink hover:bg-white">
            Promovează la membru înregistrat
          </button>
        </div>
      )}

      {form.is_registered_member && (
        <div className={gridClass}>
          <TextField id={`${idPrefix}-member-since`} label="Membru din data de" type="date" max={today}
            value={form.member_since} onChange={member_since => onChange({ member_since })} />
          <SelectField id={`${idPrefix}-member-method`} label="Metoda de intrare" value={form.member_method}
            options={METHOD_OPTIONS} onChange={member_method => onChange({ member_method })} />
        </div>
      )}

      <div className={gridClass}>
        <TextField id={`${idPrefix}-baptism-date`} label="Data botezului" type="date" max={today}
          value={form.baptism_date} onChange={baptism_date => onChange({ baptism_date })} />
        <TextField id={`${idPrefix}-baptism-church`} label="Biserica botezului" value={form.baptism_church}
          onChange={baptism_church => onChange({ baptism_church })} />
        <TextField id={`${idPrefix}-baptised-by`} label="Botezat de" value={form.baptised_by}
          onChange={baptised_by => onChange({ baptised_by })} />
      </div>
    </div>
  );
}
