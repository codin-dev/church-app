import { formatDay, STATUS_LABELS, type MemberStatusValue } from '@/lib/memberStatusChange';

interface FamilyPerson {
  member_status?: string | null;
  left_date?: string | null;
}

/** Someone who is no longer an active member: they stay in the family, shown greyed and struck through */
export const hasLeft = (person: FamilyPerson) => !!person.member_status && person.member_status !== 'active';

/** The card colour: the usual one for an active member, grey for one who left */
export const personCardClass = (person: FamilyPerson, activeClass: string) =>
  hasLeft(person) ? 'bg-slate-50 border border-line p-4 rounded-lg' : `${activeClass} p-4 rounded-lg`;

/** The name: struck through and muted for one who left */
export const personNameClass = (person: FamilyPerson, activeClass: string) =>
  hasLeft(person) ? 'text-lg font-medium text-slate-500 line-through decoration-2 hover:text-slate-700' : activeClass;

/** "Transferat · 03.12.2026", next to the relationship badge */
export function LeftTag({ person }: { person: FamilyPerson }) {
  if (!hasLeft(person)) return null;
  const label = STATUS_LABELS[person.member_status as MemberStatusValue] ?? 'Inactiv';
  const day = formatDay(person.left_date ?? null);
  return (
    <span className="ml-2 px-2 py-1 rounded-full text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-900">
      {day ? `${label} · ${day}` : label}
    </span>
  );
}
