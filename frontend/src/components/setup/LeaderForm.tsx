'use client';

import { useState, type FormEvent } from 'react';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { leaderAddedText, leaderProblem, todayIso, type LeaderFields } from '@/lib/setupSteps';
import type { ServantType } from '@/lib/api/servantTypes';
import { actionButtonClass, labelClass, TextField } from './Field';
import StepAlert from './StepAlert';
import { NETWORK_MESSAGE } from './useStepRunner';

const EMPTY: LeaderFields = { firstName: '', lastName: '', gender: '', birthDate: '' };

type LeaderFormProps = {
  /** The servant type that leads the church (the template has one). */
  leading: ServantType;
  /** The Pastor role as Utilizatori shows it (not the type's title). */
  roleName: string | null;
  onAdded: (text: string) => void;
  /** True while the form holds something typed and not added. */
  onDirty: (dirty: boolean) => void;
};

/** Optional: the first member of the church, with the leading position. */
export default function LeaderForm({ leading, roleName, onAdded, onDirty }: LeaderFormProps) {
  const [fields, setFields] = useState(EMPTY);
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = leading.name;

  const set = (patch: Partial<LeaderFields>) => {
    setFields(previous => ({ ...previous, ...patch }));
    onDirty(true);
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const problem = leaderProblem(fields, todayIso(), leading.requiresMale);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await setupAdminApi.createLeader({
        firstName: fields.firstName.trim(), lastName: fields.lastName.trim(), gender: fields.gender as 'M' | 'F', birthDate: fields.birthDate, isAdmin,
      });
      if (result.ok) {
        onDirty(false);
        onAdded(leaderAddedText(title, roleName, isAdmin));
      } else {
        setError(result.message || 'Conducătorul nu a putut fi adăugat. Încearcă din nou.');
      }
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-2xl border border-stone-200 p-4 sm:p-5" noValidate>
      <h2 className="font-display text-xl font-semibold text-stone-900">Cine conduce biserica? (nu e obligatoriu)</h2>
      <p className="text-base text-stone-600">Îl poți adăuga acum ca {title.toLowerCase()} sau mai târziu, din lista de slujitori.</p>
      <StepAlert message={error} />
      <TextField id="leader-first-name" label="Prenumele" value={fields.firstName} onChange={value => set({ firstName: value })} maxLength={255} autoComplete="off" />
      <TextField id="leader-last-name" label="Numele" value={fields.lastName} onChange={value => set({ lastName: value })} maxLength={255} autoComplete="off" />
      <fieldset>
        <legend className={labelClass}>Este</legend>
        <div className="flex flex-wrap gap-3">
          {([['M', 'Bărbat'], ['F', 'Femeie']] as const).map(([value, text]) => (
            <div key={value} className="flex min-h-12 items-center gap-3 rounded-xl border border-stone-300 px-4 text-lg">
              <input id={`leader-gender-${value}`} type="radio" name="leader-gender" checked={fields.gender === value} onChange={() => set({ gender: value })} className="h-6 w-6 accent-brand" />
              <label htmlFor={`leader-gender-${value}`} className="cursor-pointer">{text}</label>
            </div>
          ))}
        </div>
        {leading.requiresMale && <p className="mt-2 text-base text-stone-600">Poziția de {title.toLowerCase()} este rezervată bărbaților.</p>}
      </fieldset>
      <TextField id="leader-birth-date" label="Data nașterii" type="date" value={fields.birthDate} onChange={value => set({ birthDate: value })} max={todayIso()} />
      <div className="flex min-h-12 items-start gap-3">
        <input id="leader-is-admin" type="checkbox" checked={isAdmin} onChange={event => { setIsAdmin(event.target.checked); onDirty(true); }} aria-describedby="leader-is-admin-text" className="mt-1 h-6 w-6 shrink-0 accent-brand" />
        <div>
          <label htmlFor="leader-is-admin" className="block cursor-pointer text-lg font-semibold text-stone-900">Eu sunt conducătorul</label>
          <p id="leader-is-admin-text" className="text-base text-stone-600">Contul tău de administrator va fi legat de acest membru și va primi rolul {roleName ?? 'de conducător'}, care include citirea scrisorilor confidențiale.</p>
        </div>
      </div>
      <button type="submit" disabled={busy} className={actionButtonClass}>{busy ? 'Se adaugă…' : `Adaugă ${title.toLowerCase()}`}</button>
    </form>
  );
}
