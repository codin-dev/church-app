import { COLOR_FORMAT_MESSAGE, isHexColor } from '@/lib/setupSteps';
import { inputClass, labelClass } from './Field';

type ColorFieldProps = {
  id: string;
  label: string;
  hint: string;
  value: string;
  fallback: string;
  warning?: string;
  onChange: (value: string) => void;
};

/** A color picker and the same color as text. An empty text means the neutral color. */
export default function ColorField({ id, label, hint, value, fallback, warning = '', onChange }: ColorFieldProps) {
  const invalid = value !== '' && !isHexColor(value);
  const shown = isHexColor(value) ? value.toLowerCase() : fallback;
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <div className="flex items-center gap-3">
        <input
          type="color" aria-label={`${label}: alege culoarea`} value={shown} onChange={event => onChange(event.target.value)}
          className="h-12 w-14 shrink-0 cursor-pointer rounded-xl border border-stone-300 bg-white p-1"
        />
        <input
          id={id} type="text" value={value} onChange={event => onChange(event.target.value.trim())} placeholder={fallback}
          maxLength={7} spellCheck={false} autoComplete="off" aria-invalid={invalid ? true : undefined} aria-describedby={`${id}-hint`}
          className={`${inputClass} font-mono`}
        />
      </div>
      <p id={`${id}-hint`} className={`mt-2 text-base ${invalid || warning ? 'text-red-700' : 'text-stone-600'}`}>
        {invalid ? COLOR_FORMAT_MESSAGE : warning || hint}
      </p>
    </div>
  );
}
