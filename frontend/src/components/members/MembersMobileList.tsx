'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Phone } from 'lucide-react';
import { Member } from '@/types';
import { NewRecordBadge } from '@/components/ui/NewRecordBadge';
import MemberActionsMenu from './MemberActionsMenu';
import TagChips from './tags/TagChips';
import { MemberStatusBadge, dependentLabel, formatPhone, phoneHref } from './memberDisplay';

interface MembersMobileListProps {
  members: Member[];
  isNew: (createdAt?: string) => boolean;
  canDelete: boolean;
  onDelete: (member: Member) => void;
  onEditTags?: (member: Member) => void;
}

/** Phone layout (< sm): one row per member — name, tappable phone, status, "⋮". */
export default function MembersMobileList({ members, isNew, canDelete, onDelete, onEditTags }: MembersMobileListProps) {
  const router = useRouter();

  return (
    <ul className="divide-y divide-line border-y border-line sm:hidden">
      {members.map((member) => (
        <li
          key={member.id}
          onClick={() => router.push(`/dashboard/members/${member.id}`)}
          className={`flex cursor-pointer items-center gap-2 py-3 active:bg-slate-50 ${
            isNew(member.created_at) ? 'bg-cyan-50/30' : ''
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Link
                href={`/dashboard/members/${member.id}`}
                onClick={(e) => e.stopPropagation()}
                className="truncate text-base font-semibold text-ink"
              >
                {member.full_name}
              </Link>
              <NewRecordBadge isNew={isNew(member.created_at)} className="shrink-0" />
            </div>

            {member.phone_number ? (
              <a
                href={phoneHref(member.phone_number)}
                onClick={(e) => e.stopPropagation()}
                className="mt-0.5 inline-flex items-center gap-1.5 text-[15px] text-brand-ink"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                {formatPhone(member.phone_number)}
              </a>
            ) : (
              <p className="mt-0.5 text-sm text-slate-500">Fără telefon</p>
            )}

            <div className="mt-1.5 flex items-center gap-2">
              <MemberStatusBadge status={member.member_status} />
              {dependentLabel(member) && <span className="text-xs text-slate-500">{dependentLabel(member)}</span>}
            </div>
            <div className="mt-1.5"><TagChips tags={member.tags} max={3} /></div>
          </div>

          <MemberActionsMenu member={member} canDelete={canDelete} onDelete={onDelete} onEditTags={onEditTags} />
        </li>
      ))}
    </ul>
  );
}
