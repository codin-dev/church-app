'use client';

import { inputClass, labelClass } from './fieldStyles';

interface SelectFieldProps<T extends string> {
  id: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  required?: boolean;
}

/** A labelled select used by the member form sections */
export default function SelectField<T extends string>({ id, label, value, options, onChange, required }: SelectFieldProps<T>) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}{required && <span className="text-red-600"> *</span>}
      </label>
      <select id={id} value={value} onChange={event => onChange(event.target.value as T)} className={inputClass}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  );
}
