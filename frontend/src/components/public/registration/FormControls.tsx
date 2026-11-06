'use client';

import { ReactNode } from 'react';
import { DateParts, inputClass, labelClass, hintClass, monthNames } from './registrationForm';

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  placeholder?: string;
  type?: 'text' | 'email' | 'tel';
  autoComplete?: string;
  inputMode?: 'text' | 'email' | 'tel' | 'numeric';
  onBlur?: () => void;
  maxLength?: number;
}

export function TextField({ id, label, value, onChange, hint, type = 'text', maxLength = 255, ...rest }: TextFieldProps) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input id={id} type={type} value={value} maxLength={maxLength} onChange={event => onChange(event.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined} className={inputClass} {...rest} />
      {hint && <p id={`${id}-hint`} className={hintClass}>{hint}</p>}
    </div>
  );
}

interface DatePartsInputProps {
  id: string;
  legend: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  hint?: string;
  yearPlaceholder?: string;
}

/** Day, month and year as three boxes, easier than a calendar picker for most people. */
export function DatePartsInput({ id, legend, value, onChange, hint, yearPlaceholder = 'ex. 1980' }: DatePartsInputProps) {
  const set = (patch: Partial<DateParts>) => onChange({ ...value, ...patch });
  return (
    <fieldset aria-describedby={hint ? `${id}-hint` : undefined}>
      <legend className={labelClass}>{legend}</legend>
      <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[6rem_minmax(0,1fr)_8rem]">
        <div>
          <label htmlFor={`${id}-day`} className="mb-1 block text-sm text-slate-600">Ziua</label>
          <select id={`${id}-day`} value={value.day} onChange={event => set({ day: event.target.value })} className={inputClass}>
            <option value="">–</option>
            {Array.from({ length: 31 }, (_, index) => String(index + 1)).map(day => <option key={day} value={day}>{day}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-month`} className="mb-1 block text-sm text-slate-600">Luna</label>
          <select id={`${id}-month`} value={value.month} onChange={event => set({ month: event.target.value })} className={inputClass}>
            <option value="">–</option>
            {monthNames.map((name, index) => <option key={name} value={String(index + 1)}>{name}</option>)}
          </select>
        </div>
        <div className="w-36 sm:w-auto">
          <label htmlFor={`${id}-year`} className="mb-1 block text-sm text-slate-600">Anul</label>
          <input id={`${id}-year`} type="text" inputMode="numeric" maxLength={4} placeholder={yearPlaceholder} value={value.year}
            onChange={event => set({ year: event.target.value.replace(/\D/g, '').slice(0, 4) })} className={inputClass} />
        </div>
      </div>
      {hint && <p id={`${id}-hint`} className={hintClass}>{hint}</p>}
    </fieldset>
  );
}

interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

interface ChoiceCardsProps<T extends string> {
  legend: string;
  options: ChoiceOption<T>[];
  value: T | '';
  onChange: (value: T) => void;
  columns?: 2 | 4;
}

/** Big tap targets instead of a dropdown; the chosen one is clearly marked. */
export function ChoiceCards<T extends string>({ legend, options, value, onChange, columns = 2 }: ChoiceCardsProps<T>) {
  return (
    <fieldset>
      <legend className={labelClass}>{legend}</legend>
      <div className={`grid grid-cols-2 gap-3 ${columns === 4 ? 'sm:grid-cols-4' : ''}`}>
        {options.map(option => {
          const selected = value === option.value;
          return (
            <button key={option.value} type="button" onClick={() => onChange(option.value)} aria-pressed={selected}
              className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left font-semibold transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${selected ? 'border-brand bg-brand-50 text-brand-deep' : 'border-slate-200 text-slate-700 hover:border-brand-300 hover:bg-slate-50'}`}>
              <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-sm ${selected ? 'border-brand bg-brand text-white' : 'border-slate-300'}`}>
                {selected ? '✓' : ''}
              </span>
              <span>
                {option.label}
                {option.description && <span className="block text-sm font-normal text-slate-500">{option.description}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-lg font-bold text-slate-900">{children}</h3>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="leading-6 text-slate-600">{children}</p>;
}

export function TickBox({ id, checked, onChange, children }: { id: string; checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label htmlFor={id}
      className={`flex cursor-pointer items-start gap-4 rounded-2xl border-2 p-5 leading-6 transition ${checked ? 'border-brand bg-brand-50 text-brand-deep' : 'border-slate-200 text-slate-800 hover:bg-slate-50'}`}>
      <input id={id} type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)}
        className="mt-0.5 h-6 w-6 shrink-0 accent-focus" />
      <span className="font-semibold">{children}</span>
    </label>
  );
}

export type ReviewRow = [string, string];

export function ReviewCard({ title, rows, onEdit }: { title: string; rows: ReviewRow[]; onEdit: () => void }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200">
      <div className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-2 sm:px-5">
        <h3 className="font-bold text-slate-900">{title}</h3>
        <button type="button" onClick={onEdit} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-brand-ink underline underline-offset-4 hover:bg-white">
          Modifică
        </button>
      </div>
      <dl className="divide-y divide-slate-200">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-1 gap-1 bg-white px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4 sm:px-5">
            <dt className="text-sm font-medium text-slate-500">{label}</dt>
            <dd className={`break-words ${value ? 'font-semibold text-slate-900' : 'italic text-slate-400'}`}>{value || 'necompletat'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
