import type { RoleRef } from '@/lib/api/access';

const FIXED: Record<string, string> = {
  admin: 'bg-red-100 text-red-800',
  pastor: 'bg-violet-100 text-violet-800',
  secretary: 'bg-brand-100 text-brand-ink',
  member: 'bg-slate-200 text-slate-700',
};
const PALETTE = [
  'bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-800', 'bg-cyan-100 text-cyan-800',
  'bg-pink-100 text-pink-800', 'bg-lime-100 text-lime-800', 'bg-orange-100 text-orange-800',
];

/** Chip colours: fixed for the base roles, stable by id for the rest. */
export function roleChipClass(role: Pick<RoleRef, 'id' | 'key'>): string {
  return FIXED[role.key] ?? PALETTE[role.id % PALETTE.length];
}

export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
}

/** Everyone has Member, so it says nothing on a row. */
export const visibleRoles = (roles: RoleRef[]) => roles.filter(r => r.key !== 'member');
