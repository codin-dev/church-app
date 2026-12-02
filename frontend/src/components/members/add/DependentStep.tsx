'use client';

import type { FamilyStats } from '@/lib/familyApi';
import ContactSection from '../form/ContactSection';
import PersonalSection from '../form/PersonalSection';
import type { SectionProps } from '../form/types';
import FamilyPicker from './FamilyPicker';

interface DependentStepProps extends SectionProps {
  isChild: boolean;
  onIsChildChange: (isChild: boolean) => void;
  family: FamilyStats | null;
  onFamilyChange: (family: FamilyStats | null) => void;
}

/** The single data step for a dependent: the four mandatory fields, then optional contact and family */
export default function DependentStep({
  form, onChange, idPrefix, isChild, onIsChildChange, family, onFamilyChange,
}: DependentStepProps) {
  const hasContact = Boolean(form.email || form.phone_number);
  return (
    <div className="space-y-6">
      <PersonalSection form={form} onChange={onChange} idPrefix={idPrefix} basicOnly />

      <details className="group rounded-2xl border border-slate-200 open:bg-slate-50/60" open={hasContact || undefined}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-5 font-semibold text-slate-800">
          Adaugă telefon sau email (opțional)
          <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">⌄</span>
        </summary>
        <div className="px-5 pb-5 pt-2">
          <ContactSection form={form} onChange={onChange} idPrefix={idPrefix} />
        </div>
      </details>

      <div className="rounded-2xl border border-slate-200 p-5">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold text-slate-800">
          <input type="checkbox" checked={isChild} onChange={event => onIsChildChange(event.target.checked)}
            className="h-5 w-5 rounded text-brand-ink focus:ring-focus" />
          Este copilul unei familii din biserică?
        </label>
        {isChild && (
          <div className="mt-4 space-y-2">
            <FamilyPicker idPrefix={idPrefix} value={family} onChange={onFamilyChange} />
            <p className="text-sm text-slate-500">Va fi adăugat ca și copil în familie și primește adresa familiei.</p>
          </div>
        )}
      </div>
    </div>
  );
}
