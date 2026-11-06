'use client';

import { KeyboardEvent, useState } from 'react';

export type Grade = { date: string; grade: string };

/** One child of a certificate request; `schoolEdited` stops the school prefill overwriting typing. */
export interface ChildForm {
  key: number;
  childName: string;
  schoolName: string;
  className: string;
  /** Asked only when the family's records don't say (see `knownGender`) */
  childGender: '' | 'M' | 'F';
  grades: Grade[];
  schoolEdited: boolean;
}

/** The gender the records give for a child's name, matched as the name is typed or picked. */
export function knownGenderOf(childName: string, genders: Record<string, 'M' | 'F'>): 'M' | 'F' | undefined {
  const key = childName.trim().toLocaleLowerCase('ro-RO');
  return Object.entries(genders).find(([name]) => name.trim().toLocaleLowerCase('ro-RO') === key)?.[1];
}

export const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-focus focus:ring-4 focus:ring-brand-100';

function getTodayInRomania(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

interface Props {
  child: ChildForm;
  index: number;
  total: number;
  withGrades: boolean;
  /** Children of the verified contact's family, offered as suggestions. */
  suggestions: string[];
  /** Boy or girl from the records for the name entered; when set, the form doesn't ask */
  knownGender?: 'M' | 'F';
  onChange: (patch: Partial<ChildForm>) => void;
  onNameBlur: (childName: string) => void;
  onRemove?: () => void;
}

export default function CertificateChildFields({
  child, index, total, withGrades, suggestions, knownGender, onChange, onNameBlur, onRemove,
}: Props) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const id = (field: string) => `child-${child.key}-${field}`;
  const listId = id('options');
  const matching = suggestions.filter(name =>
    name.toLocaleLowerCase().includes(child.childName.trim().toLocaleLowerCase())
  );
  const showList = open && matching.length > 0;

  const setName = (childName: string) => onChange({ childName, ...(child.schoolEdited ? {} : { schoolName: '' }) });
  const choose = (childName: string) => {
    setName(childName);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
    } else if (event.key === 'ArrowDown' && matching.length > 0) {
      event.preventDefault();
      setOpen(true);
      setHighlighted(value => Math.min(value + 1, matching.length - 1));
    } else if (event.key === 'ArrowUp' && matching.length > 0) {
      event.preventDefault();
      setOpen(true);
      setHighlighted(value => Math.max(value - 1, 0));
    } else if (event.key === 'Enter' && open && matching.length > 0) {
      event.preventDefault();
      choose(matching[Math.max(highlighted, 0)]);
    }
  };

  const updateGrade = (gradeIndex: number, field: keyof Grade, value: string) =>
    onChange({ grades: child.grades.map((grade, i) => i === gradeIndex ? { ...grade, [field]: value } : grade) });

  const title = total > 1 ? `Copilul ${index + 1}` : 'Copilul';

  return (
    <fieldset aria-labelledby={id('title')} className="space-y-5 rounded-2xl border border-slate-200 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id={id('title')} className="text-lg font-bold text-slate-900">{title}</h3>
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label={`Elimină ${child.childName.trim() || title.toLocaleLowerCase('ro-RO')}`}
            className="min-h-11 rounded-lg px-3 text-sm font-semibold text-red-700 hover:bg-red-50">
            Elimină
          </button>
        )}
      </div>

      <div>
        <label htmlFor={id('name')} className="mb-2 block font-semibold text-slate-800">Numele copilului</label>
        <div className="relative">
          <input
            id={id('name')}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-expanded={showList}
            aria-controls={showList ? listId : undefined}
            aria-describedby={id('hint')}
            aria-activedescendant={showList && highlighted >= 0 && matching[highlighted] ? `${listId}-${highlighted}` : undefined}
            value={child.childName}
            onChange={event => {
              setName(event.target.value);
              setHighlighted(-1);
              setOpen(true);
            }}
            onFocus={() => {
              setHighlighted(-1);
              setOpen(matching.length > 0);
            }}
            onBlur={() => {
              setOpen(false);
              onNameBlur(child.childName);
            }}
            onKeyDown={onKeyDown}
            required
            minLength={2}
            maxLength={255}
            autoComplete="off"
            placeholder="Nume și prenume"
            className={`${inputClass} ${suggestions.length > 0 ? 'pr-12' : ''}`}
          />
          {suggestions.length > 0 && (
            <button
              type="button"
              aria-label={open ? 'Ascunde lista copiilor' : 'Afișează lista copiilor'}
              aria-expanded={open}
              aria-controls={showList ? listId : undefined}
              tabIndex={-1}
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                setHighlighted(-1);
                setOpen(value => !value);
              }}
              className="absolute right-1 top-1 flex h-12 w-12 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-focus"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={`h-5 w-5 transition-transform ${open ? 'rotate-180' : ''}`}>
                <path fillRule="evenodd" d="M5.22 7.47a.75.75 0 0 1 1.06 0L10 11.19l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.53a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
            </button>
          )}
          {open && suggestions.length > 0 && (
            matching.length > 0 ? (
              <ul id={listId} role="listbox" className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                {matching.map((name, optionIndex) => (
                  <li key={name} role="presentation">
                    <button
                      id={`${listId}-${optionIndex}`}
                      type="button"
                      role="option"
                      aria-selected={optionIndex === highlighted}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => choose(name)}
                      className={`w-full px-4 py-3 text-left text-slate-900 hover:bg-brand-50 ${optionIndex === highlighted ? 'bg-brand-50' : ''}`}
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="absolute z-10 mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-lg">
                Nicio sugestie. Puteți introduce numele copilului manual.
              </p>
            )
          )}
        </div>
        <p id={id('hint')} className="mt-2 text-sm text-slate-600">
          {suggestions.length > 0 ? 'Selectați un nume din listă sau introduceți-l manual.' : 'Introduceți numele copilului manual.'}
        </p>
      </div>

      {!knownGender && (
        <fieldset>
          <legend className="mb-2 block font-semibold text-slate-800">Copilul este</legend>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            {([['M', 'Băiat'], ['F', 'Fată']] as const).map(([value, text]) => (
              <label key={value}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-4 font-semibold transition focus-within:ring-4 focus-within:ring-brand-100 ${
                  child.childGender === value ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}>
                <input type="radio" name={id('gender')} value={value} checked={child.childGender === value}
                  onChange={() => onChange({ childGender: value })} required className="sr-only" />
                {text}
              </label>
            ))}
          </div>
          <p className="mt-2 text-sm text-slate-600">Ca adeverința să fie scrisă corect (elev sau elevă).</p>
        </fieldset>
      )}

      <div>
        <label htmlFor={id('school')} className="mb-2 block font-semibold text-slate-800">Numele școlii</label>
        <input id={id('school')} type="text" value={child.schoolName}
          onChange={event => onChange({ schoolName: event.target.value, schoolEdited: true })}
          required minLength={2} maxLength={255} autoComplete="off" placeholder="De exemplu: Școala Gimnazială nr. 5" className={inputClass} />
      </div>

      <div>
        <label htmlFor={id('class')} className="mb-2 block font-semibold text-slate-800">Clasa copilului</label>
        <input id={id('class')} type="text" value={child.className} onChange={event => onChange({ className: event.target.value })}
          required minLength={1} maxLength={255} autoComplete="off" placeholder="De exemplu: clasa a V-a B" className={inputClass} />
      </div>

      {withGrades && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5" aria-labelledby={id('grades')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 id={id('grades')} className="font-bold text-slate-900">Notele copilului</h3>
              <p className="mt-1 text-sm text-slate-600">Adăugați data și nota pentru fiecare înregistrare.</p>
            </div>
            <button type="button" onClick={() => onChange({ grades: [...child.grades, { date: '', grade: '' }] })} disabled={child.grades.length >= 30}
              className="min-h-11 rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50">
              + Adaugă notă
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {child.grades.map((grade, gradeIndex) => (
              <div key={gradeIndex} className="grid grid-cols-1 gap-3 rounded-xl bg-white p-3 sm:grid-cols-[1fr_1fr_auto]">
                <div>
                  <label htmlFor={id(`grade-date-${gradeIndex}`)} className="mb-1 block text-sm font-medium text-slate-700">Data notei</label>
                  <input id={id(`grade-date-${gradeIndex}`)} type="date" max={getTodayInRomania()} value={grade.date}
                    onChange={event => updateGrade(gradeIndex, 'date', event.target.value)} required className={inputClass} />
                </div>
                <div>
                  <label htmlFor={id(`grade-value-${gradeIndex}`)} className="mb-1 block text-sm font-medium text-slate-700">Nota</label>
                  <input id={id(`grade-value-${gradeIndex}`)} type="text" maxLength={20} value={grade.grade}
                    onChange={event => updateGrade(gradeIndex, 'grade', event.target.value)} required placeholder="De exemplu: 10, FB"
                    className={inputClass} />
                </div>
                {child.grades.length > 1 && (
                  <button type="button" aria-label={`Șterge nota ${gradeIndex + 1}`}
                    onClick={() => onChange({ grades: child.grades.filter((_, i) => i !== gradeIndex) })}
                    className="min-h-11 self-end rounded-lg px-3 font-semibold text-red-700 hover:bg-red-50 sm:mb-1">Șterge</button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </fieldset>
  );
}
