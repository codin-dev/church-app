'use client';

import { HTMLInputTypeAttribute } from 'react';
import { hintClass, inputClass, labelClass } from './fieldStyles';

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: HTMLInputTypeAttribute;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  max?: string;
  error?: string | null;
  onBlur?: () => void;
  autoComplete?: string;
}

/** A labelled input used by all member form sections */
export default function TextField({
  id, label, value, onChange, type = 'text', required, placeholder, hint, max, error, onBlur, autoComplete,
}: TextFieldProps) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}{required && <span className="text-red-600"> *</span>}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={event => onChange(event.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        max={max}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${inputClass} ${error ? 'border-red-500' : ''}`}
      />
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-600">{error}</p>}
      {hint && <p className={hintClass}>{hint}</p>}
    </div>
  );
}
