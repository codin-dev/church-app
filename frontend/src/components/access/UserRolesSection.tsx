import { useState } from 'react';
import type { RoleSummaryDto, UserDetailDto } from '@/lib/api/access';

interface Props {
  user: UserDetailDto;
  roles: RoleSummaryDto[];
  busyRoleId: number | null;
  onToggle: (role: RoleSummaryDto, on: boolean) => void;
}

const SHOWN_BY_DEFAULT = 5;
// Follows the main pastor picked on the church servants page, never switched by hand.
const SENIOR_PASTOR_ROLE = 'senior_pastor';

/** One switch per role; the change is sent as soon as it is flipped. */
export default function UserRolesSection({ user, roles, busyRoleId, onToggle }: Props) {
  const [showAll, setShowAll] = useState(false);
  const has = (id: number) => user.roles.some(r => r.id === id);
  // The person's own roles first, then the rest in the usual order.
  const ordered = [...roles.filter(r => has(r.id)), ...roles.filter(r => !has(r.id))];
  const visible = showAll ? ordered : ordered.slice(0, Math.max(SHOWN_BY_DEFAULT, user.roles.length));
  const hidden = ordered.length - visible.length;

  return (
    <section aria-labelledby="user-roles-heading">
      <h3 id="user-roles-heading" className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Roluri</h3>
      <ul className="flex flex-col gap-2">
        {visible.map(role => {
          const on = has(role.id);
          const followsPick = role.key === SENIOR_PASTOR_ROLE;
          return (
            <li key={role.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{role.displayName}</span>
                <span className="block text-sm text-slate-500">
                  {followsPick ? 'Se schimbă din pagina Slujitori biserică, la Semnatari documente' : role.summary}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={role.displayName}
                disabled={busyRoleId !== null || followsPick}
                onClick={() => onToggle(role, !on)}
                className={`relative h-7 w-12 flex-none rounded-full transition disabled:opacity-60 ${on ? 'switch-on' : 'bg-slate-300'}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-1 h-5 w-5 rounded-full switch-thumb shadow transition-all ${on ? 'left-6' : 'left-1'}`}
                />
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button type="button" onClick={() => setShowAll(true)} className="mt-2 text-sm font-semibold text-brand hover:underline">
          + încă {hidden} {hidden === 1 ? 'rol' : 'roluri'}
        </button>
      )}
    </section>
  );
}
