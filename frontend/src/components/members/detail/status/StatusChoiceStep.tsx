'use client';

import { BadgeCheck, Church, Feather, Gavel, UserX, type LucideIcon } from 'lucide-react';
import { choicesFor, type MemberStatusValue } from '@/lib/memberStatusChange';

const ICONS: Record<MemberStatusValue, LucideIcon> = {
  active: BadgeCheck, transfer: Church, deceased: Feather, excluded: Gavel, manual: UserX,
};

interface Props {
  current: MemberStatusValue;
  selected: MemberStatusValue | null;
  onSelect: (status: MemberStatusValue) => void;
}

/** Step 1: "Ce s-a întâmplat?", one large card per status instead of a select */
export default function StatusChoiceStep({ current, selected, onSelect }: Props) {
  return (
    <fieldset>
      <legend className="mb-3 text-base font-semibold text-slate-900">
        {current === 'active' ? 'Ce s-a întâmplat?' : 'Ce doriți să faceți?'}
      </legend>
      <div className="space-y-2" role="radiogroup">
        {choicesFor(current).map(choice => {
          const Icon = ICONS[choice.value];
          const isSelected = selected === choice.value;
          const isCurrent = choice.value === current;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelect(choice.value)}
              className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40 ${
                isSelected ? 'border-brand bg-brand-50 ring-1 ring-brand' : 'border-line-strong bg-surface hover:bg-slate-50'
              }`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${isSelected ? 'text-brand-ink' : 'text-slate-500'}`} aria-hidden="true" />
              <span>
                <span className="block font-semibold text-slate-900">
                  {isCurrent ? `${choice.title} (corectează detaliile)` : choice.title}
                </span>
                <span className="block text-sm text-slate-600">{choice.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
