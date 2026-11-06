import type { ReactNode, Ref } from 'react';

export const inputClass =
  'block w-full min-h-12 rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-brand focus:ring-2 focus:ring-focus/20';
export const labelClass = 'mb-2 block text-base font-medium text-stone-800';
export const linkButtonClass =
  'inline-flex min-h-12 items-center justify-center rounded-xl border border-stone-300 bg-white px-5 text-base font-semibold text-stone-800 transition hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60';
export const actionButtonClass =
  'inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 text-base font-semibold text-white transition hover:bg-brand-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60';

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  type?: string;
  required?: boolean;
  maxLength?: number;
  autoComplete?: string;
  inputRef?: Ref<HTMLInputElement>;
  invalid?: boolean;
  mono?: boolean;
  placeholder?: string;
  max?: string;
};

/** A labelled input with its help text tied to it, in the size the wizard uses. */
export function TextField({ id, label, value, onChange, hint, type = 'text', required, maxLength, autoComplete, inputRef, invalid, mono, placeholder, max }: TextFieldProps) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input
        id={id} ref={inputRef} type={type} value={value} onChange={event => onChange(event.target.value)}
        required={required} maxLength={maxLength} autoComplete={autoComplete} placeholder={placeholder} max={max}
        aria-invalid={invalid ? true : undefined} aria-describedby={hint ? `${id}-hint` : undefined}
        className={`${inputClass}${mono ? ' font-mono' : ''}`}
      />
      {hint && <p id={`${id}-hint`} className="mt-2 text-base text-stone-600">{hint}</p>}
    </div>
  );
}
