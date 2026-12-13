'use client';

import ContactMenu from '@/components/ui/ContactMenu';
import Link from 'next/link';
import { calculateAge } from '@/lib/dateUtils';
import { LeftTag, personCardClass, personNameClass } from './memberLeft';

export type FamilyRole = 'head' | 'spouse' | 'child';

const ROLES: Record<FamilyRole, { label: string; badge: string; card: string }> = {
  head: { label: 'Cap Familie', badge: 'bg-purple-100 text-purple-800', card: 'bg-purple-50' },
  spouse: { label: 'Soț/Soție', badge: 'bg-pink-100 text-pink-800', card: 'bg-pink-50' },
  child: { label: 'Copil', badge: 'bg-brand-100 text-brand-ink', card: 'bg-brand-50' },
};

export interface FamilyPerson {
  id: number;
  full_name: string;
  birth_date?: string | null;
  email?: string | null;
  phone_number?: string | null;
  member_status?: string | null;
  left_date?: string | null;
}

interface Props {
  person: FamilyPerson;
  role: FamilyRole;
  /** Links the name to the member record */
  canView: boolean;
  /** Given only to whoever may change the family */
  onRemove?: () => void;
}

/** One person of a family: name, role, age and contact; greyed and struck through once they are no longer a member */
export default function FamilyPersonCard({ person, role, canView, onRemove }: Props) {
  const style = ROLES[role];
  return (
    <div className={personCardClass(person, style.card)}>
      <div className="flex justify-between items-start mb-2">
        <div>
          {canView ? (
            <Link href={`/dashboard/members/${person.id}`}
              className={personNameClass(person, 'text-lg font-medium text-brand-ink hover:text-brand-deep')}>
              {person.full_name}
            </Link>
          ) : (
            <span className={personNameClass(person, 'text-lg font-medium text-slate-900')}>{person.full_name}</span>
          )}
          <div className="mt-1">
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${style.badge}`}>{style.label}</span>
            <LeftTag person={person} />
          </div>
        </div>
        {onRemove && (
          <button onClick={onRemove} className="text-red-600 hover:text-red-800 text-sm">Elimină</button>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 text-sm">
        <div>
          <span className="text-slate-600">Vârstă:</span>{' '}
          <span className="font-medium">{calculateAge(person.birth_date) ?? '-'} ani</span>
        </div>
        <div className="min-w-0">
          <span className="text-slate-600">Email:</span>{' '}
          {person.email ? <ContactMenu kind="email" value={person.email} className="font-medium text-brand-ink" /> : <span className="font-medium">N/A</span>}
        </div>
        <div className="min-w-0">
          <span className="text-slate-600">Telefon:</span>{' '}
          {person.phone_number ? <ContactMenu kind="phone" value={person.phone_number} className="font-medium text-brand-ink" /> : <span className="font-medium">N/A</span>}
        </div>
      </div>
    </div>
  );
}
