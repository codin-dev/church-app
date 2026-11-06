import { Search } from 'lucide-react';
import type { UserListItemDto } from '@/lib/api/access';
import RoleChip from './RoleChip';
import { initialsOf, visibleRoles } from './roleStyle';

interface Props {
  users: UserListItemDto[];
  search: string;
  onSearch: (value: string) => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
}

function lastSeen(user: UserListItemDto): string {
  if (!user.isActive) return 'Cont dezactivat';
  if (!user.lastLoginAt) return 'Nu s-a conectat încă';
  return `Ultima dată: ${new Date(user.lastLoginAt).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' })}`;
}

export default function UserList({ users, search, onSearch, selectedId, onSelect }: Props) {
  return (
    <div>
      <label className="relative block">
        <span className="sr-only">Caută un om</span>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={e => onSearch(e.target.value)}
          placeholder="Caută după nume, email sau telefon…"
          className="min-h-12 w-full rounded-xl border border-line-strong bg-white pl-10 pr-3 text-base text-ink placeholder:text-slate-400"
        />
      </label>
      {users.length === 0 ? (
        <p className="py-8 text-center text-slate-600">Nu am găsit pe nimeni.</p>
      ) : (
        <ul aria-label="Oameni" className="mt-3 divide-y divide-line">
          {users.map(user => {
            const selected = user.id === selectedId;
            return (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => onSelect(user.id)}
                  aria-current={selected ? 'true' : undefined}
                  className={`flex w-full items-center gap-3 px-2 py-3 text-left transition hover:bg-slate-50 ${
                    selected ? 'border-l-4 border-brand bg-brand/5' : ''
                  } ${user.isActive ? '' : 'opacity-60'}`}
                >
                  <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700">
                    {initialsOf(user.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-ink">{user.name}</span>
                    <span className="block text-sm text-slate-500">{lastSeen(user)}</span>
                  </span>
                  <span className="hidden flex-wrap justify-end gap-1 sm:flex">
                    {visibleRoles(user.roles).map(role => <RoleChip key={role.id} role={role} />)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
