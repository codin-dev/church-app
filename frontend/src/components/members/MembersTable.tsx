'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { Member } from '@/types';
import { NewRecordBadge } from '@/components/ui/NewRecordBadge';
import SortableHeader, { listThClass } from '@/components/ui/SortableHeader';
import MemberActionsMenu from './MemberActionsMenu';
import TagChips from './tags/TagChips';
import { MemberStatusBadge, dependentLabel, formatPhone, getInitials, phoneHref } from './memberDisplay';

export type MemberSortField = 'full_name' | 'phone_number' | 'is_registered_member';
export type SortDirection = 'asc' | 'desc';

interface MembersTableProps {
  members: Member[];
  isNew: (createdAt?: string) => boolean;
  canDelete: boolean;
  onDelete: (member: Member) => void;
  onEditTags?: (member: Member) => void;
  sortField: MemberSortField;
  sortDirection: SortDirection;
  onSort: (field: MemberSortField) => void;
}

/**
 * Tablet + desktop layout (sm and up). Tablet: name, phone, status, "⋮".
 * Desktop (lg): initials, email under the phone when present, inline edit button.
 */
export default function MembersTable({
  members, isNew, canDelete, onDelete, onEditTags, sortField, sortDirection, onSort,
}: MembersTableProps) {
  const router = useRouter();

  const sortProps = { sortField, sortDirection, onSort };

  return (
    <table className="hidden w-full table-fixed sm:table">
      <thead className="bg-slate-50">
        <tr>
          <SortableHeader field="full_name" {...sortProps} className="w-[44%] lg:w-[36%]">Nume</SortableHeader>
          <SortableHeader field="phone_number" {...sortProps} className="w-[28%] lg:w-[32%]">
            <span className="lg:hidden">Telefon</span><span className="hidden lg:inline">Contact</span>
          </SortableHeader>
          <SortableHeader field="is_registered_member" {...sortProps} className="w-[18%] lg:w-[16%]">Status</SortableHeader>
          <th className={`${listThClass} w-[10%] lg:w-[16%] text-right`}>
            <span className="sr-only lg:not-sr-only">Acțiuni</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {members.map((member) => {
          const memberIsNew = isNew(member.created_at);
          return (
            <tr
              key={member.id}
              onClick={() => router.push(`/dashboard/members/${member.id}`)}
              className={`cursor-pointer hover:bg-slate-50 ${memberIsNew ? 'bg-cyan-50/30' : ''}`}
            >
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-ink lg:flex" aria-hidden="true">
                    {getInitials(member)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/dashboard/members/${member.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="truncate font-semibold text-ink hover:underline"
                      >
                        {member.full_name}
                      </Link>
                      <NewRecordBadge isNew={memberIsNew} className="shrink-0" />
                    </div>
                    {dependentLabel(member) && <p className="text-xs text-slate-500">{dependentLabel(member)}</p>}
                    <div className="mt-1"><TagChips tags={member.tags} max={3} /></div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-sm">
                {member.phone_number ? (
                  <a
                    href={phoneHref(member.phone_number)}
                    onClick={(e) => e.stopPropagation()}
                    className="whitespace-nowrap text-brand-ink hover:underline"
                  >
                    {formatPhone(member.phone_number)}
                  </a>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
                {member.email && (
                  <p className="hidden truncate text-xs text-slate-500 lg:block" title={member.email}>{member.email}</p>
                )}
              </td>
              <td className="px-4 py-3">
                <MemberStatusBadge status={member.member_status} />
              </td>
              <td className="px-2 py-1.5">
                <div className="flex items-center justify-end">
                  <Link
                    href={`/dashboard/members/${member.id}/edit`}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Editează ${member.full_name}`}
                    title="Editează"
                    className="hidden h-12 w-12 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition lg:flex"
                  >
                    <Pencil className="h-5 w-5" aria-hidden="true" />
                  </Link>
                  <MemberActionsMenu member={member} canDelete={canDelete} onDelete={onDelete} onEditTags={onEditTags} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
