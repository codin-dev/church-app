import type { RoleSummaryDto } from '@/lib/api/access';
import { roleChipClass } from './roleStyle';

interface Props {
  roles: RoleSummaryDto[];
  onShowPeople: (roleKey: string) => void;
  onEdit: (roleId: number) => void;
  onCreate: () => void;
}

const MAX_AVATARS = 4;

export default function RoleCards({ roles, onShowPeople, onEdit, onCreate }: Props) {
  return (
    <section aria-label="Roluri">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Roluri</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {roles.map(role => (
          <li key={role.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${roleChipClass(role)}`}>{role.displayName}</span>
              {!role.isAdmin && (
                <button type="button" onClick={() => onEdit(role.id)} className="text-sm font-semibold text-brand hover:underline">
                  Modifică
                </button>
              )}
            </div>
            <p className="text-sm text-slate-600">{role.summary}</p>
            <button
              type="button"
              onClick={() => onShowPeople(role.key)}
              className="flex items-center gap-2 text-left"
              aria-label={`Vezi cei ${role.userCount} oameni cu rolul ${role.displayName}`}
            >
              <span className="flex" aria-hidden="true">
                {role.sampleUsers.slice(0, MAX_AVATARS).map((u, i) => (
                  <span
                    key={u.id}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-xs font-bold text-slate-700 ${i ? '-ml-2' : ''}`}
                  >
                    {u.initials}
                  </span>
                ))}
                {role.userCount > MAX_AVATARS && (
                  <span className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-100 text-xs font-bold text-slate-600">
                    +{role.userCount - MAX_AVATARS}
                  </span>
                )}
              </span>
              <span className="text-sm text-slate-600">
                {role.userCount === 0 ? 'Nimeni încă' : role.userCount === 1 ? '1 om' : `${role.userCount} oameni`}
              </span>
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onCreate}
            className="flex h-full min-h-28 w-full items-center justify-center rounded-2xl border-2 border-dashed border-line-strong text-base font-semibold text-brand-ink hover:bg-brand/5"
          >
            + Rol nou
          </button>
        </li>
      </ul>
    </section>
  );
}
