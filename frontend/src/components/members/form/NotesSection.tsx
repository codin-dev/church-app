'use client';

import { inputClass, labelClass } from './fieldStyles';
import type { SectionProps } from './types';

/** Free notes about the person */
export default function NotesSection({ form, onChange, idPrefix }: SectionProps) {
  return (
    <div>
      <label htmlFor={`${idPrefix}-notes`} className={labelClass}>Note</label>
      <textarea id={`${idPrefix}-notes`} rows={5} value={form.notes}
        onChange={event => onChange({ notes: event.target.value })} className={inputClass} />
    </div>
  );
}
