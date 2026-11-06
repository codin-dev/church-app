'use client';

import { useRef } from 'react';
import { ChildRow, MaritalStatus, emptyDate, maritalStatusLabels, maxChildren } from './registrationForm';
import { ChoiceCards, DatePartsInput, Hint, SectionTitle, TextField } from './FormControls';
import type { StepProps } from './PersonalSteps';

export default function FamilyStep({ form, update }: StepProps) {
  const nextKey = useRef(form.children.reduce((max, child) => Math.max(max, child.key), 0) + 1);
  const setChild = (key: number, patch: Partial<ChildRow>) =>
    update({ children: form.children.map(child => child.key === key ? { ...child, ...patch } : child) });
  const addChild = () => update({
    children: [...form.children, { key: nextKey.current++, firstName: '', lastName: form.lastName.trim(), birthDate: emptyDate(), gender: '' }],
  });
  const removeChild = (key: number) => update({ children: form.children.filter(child => child.key !== key) });

  return (
    <div className="space-y-8">
      <ChoiceCards<MaritalStatus> legend="Starea civilă" value={form.maritalStatus} columns={4}
        onChange={maritalStatus => update({ maritalStatus })}
        options={(Object.keys(maritalStatusLabels) as MaritalStatus[]).map(value => ({ value, label: maritalStatusLabels[value] }))} />

      {form.maritalStatus === 'M' && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <SectionTitle>Soțul / soția</SectionTitle>
          <TextField id="register-spouse-name" label="Numele și prenumele soțului / soției" value={form.spouseName}
            onChange={spouseName => update({ spouseName })} />
          <TextField id="register-spouse-religion" label="Apartenența religioasă a soțului / soției" value={form.spouseReligion}
            onChange={spouseReligion => update({ spouseReligion })} placeholder="ex. ortodox, catolic, baptist"
            hint="Dacă soțul / soția este deja membru(ă) al bisericii, scrie asta aici." />
        </div>
      )}

      <div className="space-y-5 border-t border-slate-200 pt-7">
        <SectionTitle>Copiii familiei</SectionTitle>
        <Hint>Adaugă copiii tăi, câte unul pe rând. Dacă nu ai copii, mergi mai departe.</Hint>

        {form.children.map((child, index) => (
          <div key={child.key} className="space-y-5 rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold text-slate-900">Copilul {index + 1}</p>
              <button type="button" onClick={() => removeChild(child.key)}
                className="min-h-11 rounded-xl px-3 text-sm font-semibold text-red-700 hover:bg-red-50">
                Șterge
              </button>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <TextField id={`register-child-${child.key}-last-name`} label="Nume de familie" value={child.lastName}
                onChange={lastName => setChild(child.key, { lastName })} />
              <TextField id={`register-child-${child.key}-first-name`} label="Prenume" value={child.firstName}
                onChange={firstName => setChild(child.key, { firstName })} />
            </div>
            <DatePartsInput id={`register-child-${child.key}-birth-date`} legend="Data nașterii" value={child.birthDate}
              onChange={birthDate => setChild(child.key, { birthDate })} />
            <ChoiceCards<'M' | 'F'> legend="Este" value={child.gender} onChange={gender => setChild(child.key, { gender })}
              options={[{ value: 'M', label: 'Băiat' }, { value: 'F', label: 'Fată' }]} />
          </div>
        ))}

        {form.children.length < maxChildren && (
          <button type="button" onClick={addChild}
            className="min-h-14 w-full rounded-2xl border-2 border-dashed border-slate-300 px-4 font-semibold text-slate-700 hover:border-brand-300 hover:bg-slate-50">
            + {form.children.length ? 'Adaugă încă un copil' : 'Adaugă un copil'}
          </button>
        )}
      </div>
    </div>
  );
}
