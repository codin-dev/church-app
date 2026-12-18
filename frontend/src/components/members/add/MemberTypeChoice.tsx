'use client';

import { UserPlus, Users } from 'lucide-react';

export type NewPersonType = 'dependent' | 'member';

const OPTIONS: { type: NewPersonType; title: string; description: string; icon: typeof Users }[] = [
  {
    type: 'dependent',
    title: 'Aparținător',
    description: 'Frecventează biserica, dar nu e membru înscris: copii, aparținători, persoane care se pregătesc de botez. Doar datele de bază.',
    icon: Users,
  },
  {
    type: 'member',
    title: 'Membru înregistrat',
    description: 'Membru al bisericii, cu date de contact și de botez.',
    icon: UserPlus,
  },
];

interface MemberTypeChoiceProps {
  value: NewPersonType | null;
  onChoose: (type: NewPersonType) => void;
}

/** Step 1 of adding: two large cards, dependent or registered member */
export default function MemberTypeChoice({ value, onChoose }: MemberTypeChoiceProps) {
  return (
    <div className="space-y-3" role="group" aria-label="Pe cine adaugi">
      {OPTIONS.map(option => (
        <button
          key={option.type}
          type="button"
          onClick={() => onChoose(option.type)}
          aria-pressed={value === option.type}
          className={`choice-card flex min-h-24 w-full items-start gap-4 rounded-2xl border-2 p-5 text-left transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${value === option.type ? 'choice-selected' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-ink" aria-hidden="true">
            <option.icon className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-lg font-bold text-slate-900">{option.title}</span>
            <span className="mt-1 block leading-6 text-slate-600">{option.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
