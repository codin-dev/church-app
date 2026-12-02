'use client';

import SelectField from './SelectField';
import TextField from './TextField';
import { gridClass } from './fieldStyles';
import { GENDER_OPTIONS, MARITAL_OPTIONS } from './labels';
import type { SectionProps } from './types';
import { todayISO } from '@/lib/memberForm';

interface PersonalSectionProps extends SectionProps {
  /** Only the four mandatory fields (adding a dependent) */
  basicOnly?: boolean;
}

/** Name, birth date, gender, marital status and, for married people, the spouse */
export default function PersonalSection({ form, onChange, idPrefix, basicOnly }: PersonalSectionProps) {
  const today = todayISO();
  return (
    <div className="space-y-5">
      <div className={gridClass}>
        <TextField id={`${idPrefix}-first-name`} label="Prenume" required value={form.first_name}
          onChange={first_name => onChange({ first_name })} placeholder="ex: Ion" autoComplete="off" />
        <TextField id={`${idPrefix}-last-name`} label="Nume" required value={form.last_name}
          onChange={last_name => onChange({ last_name })} placeholder="ex: Popescu" autoComplete="off" />
        <TextField id={`${idPrefix}-birth-date`} label="Data nașterii" required type="date" max={today}
          value={form.birth_date} onChange={birth_date => onChange({ birth_date })} />
        <SelectField id={`${idPrefix}-gender`} label="Gen" required value={form.gender} options={GENDER_OPTIONS}
          onChange={gender => onChange({ gender })} />
        {!basicOnly && (
          <SelectField id={`${idPrefix}-marital-status`} label="Stare civilă" value={form.marital_status}
            options={MARITAL_OPTIONS} onChange={marital_status => onChange({ marital_status })} />
        )}
      </div>

      {!basicOnly && form.marital_status === 'M' && (
        <fieldset className="rounded-2xl border border-slate-200 p-5">
          <legend className="px-2 text-sm font-semibold text-slate-700">Soț/Soție (dacă nu este membru)</legend>
          <div className={gridClass}>
            <TextField id={`${idPrefix}-spouse-name`} label="Nume soț/soție" value={form.spouse_name}
              onChange={spouse_name => onChange({ spouse_name })} />
            <TextField id={`${idPrefix}-spouse-religion`} label="Religia soț/soție" value={form.spouse_religion}
              onChange={spouse_religion => onChange({ spouse_religion })} />
          </div>
        </fieldset>
      )}
    </div>
  );
}
