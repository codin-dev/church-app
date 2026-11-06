import type { RoleSummaryDto, UserListItemDto } from '@/lib/api/access';

export const INACTIVE_FILTER = 'inactive';

interface Props {
  users: UserListItemDto[];
  roles: RoleSummaryDto[];
  active: string | null;
  onChange: (filter: string | null) => void;
}

/** One filter at a time: everyone, a role, or the deactivated accounts. */
export default function RoleFilterChips({ users, roles, active, onChange }: Props) {
  const countFor = (key: string) => users.filter(u => u.roles.some(r => r.key === key)).length;
  const inactive = users.filter(u => !u.isActive).length;
  const chips = [
    { key: null, label: 'Toți', count: users.length },
    ...roles.filter(r => r.key !== 'member').map(r => ({ key: r.key, label: r.displayName, count: countFor(r.key) })),
    ...(inactive ? [{ key: INACTIVE_FILTER, label: 'Inactivi', count: inactive }] : []),
  ];
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrează după rol">
      {chips.map(chip => {
        const on = chip.key === active;
        return (
          <button
            key={chip.key ?? 'all'}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(chip.key)}
            className={`min-h-10 rounded-full border px-3.5 text-sm font-semibold transition ${
              on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {chip.label} <span className={on ? 'text-white/80' : 'text-slate-500'}>{chip.count}</span>
          </button>
        );
      })}
    </div>
  );
}
