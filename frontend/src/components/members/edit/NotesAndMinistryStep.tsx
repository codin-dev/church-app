'use client';

import Link from 'next/link';
import type { MinistryRole } from '@/lib/api/ministryRoles';
import NotesSection from '../form/NotesSection';
import type { SectionProps } from '../form/types';

interface NotesAndMinistryStepProps extends SectionProps {
  ministryRoles: MinistryRole[];
  selectedRoleIds: Set<number>;
  onToggleRole: (roleId: number) => void;
  userId?: number | null;
  isAdmin: boolean;
}

/** Last data step of the edit wizard: notes, ministry roles (men only) and the account link */
export default function NotesAndMinistryStep({
  form, onChange, idPrefix, ministryRoles, selectedRoleIds, onToggleRole, userId, isAdmin,
}: NotesAndMinistryStepProps) {
  return (
    <div className="space-y-8">
      <NotesSection form={form} onChange={onChange} idPrefix={idPrefix} />

      {form.gender === 'M' && ministryRoles.length > 0 && (
        <fieldset>
          <legend className="mb-3 text-lg font-semibold text-slate-900">Roluri slujire</legend>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {ministryRoles.map(role => (
              <label key={role.id} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="checkbox" checked={selectedRoleIds.has(role.id)} onChange={() => onToggleRole(role.id)}
                  className="h-5 w-5 rounded text-brand-ink focus:ring-focus" />
                <span className="text-slate-700">{role.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <section>
        <h3 className="mb-3 text-lg font-semibold text-slate-900">Cont și acces</h3>
        {userId ? (
          <span className="inline-flex items-center rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-800">✓ Cont revendicat</span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-800">Fără cont</span>
        )}
        {userId && isAdmin && (
          <p className="mt-3">
            <Link href={`/dashboard/users?user=${userId}`} className="font-semibold text-brand hover:underline">
              Vezi și schimbă rolurile în Utilizatori și acces →
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
