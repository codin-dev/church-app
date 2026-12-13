'use client';

import { Info } from 'lucide-react';
import type { Member } from '@/types';
import { formatDay, STATUS_LABELS, type MemberStatusValue } from '@/lib/memberStatusChange';

interface Props {
  member: Member;
  /** Absent for whoever may not change the status */
  onFix?: () => void;
  onReactivate?: () => void;
}

/** One calm line for a member who left: what happened and when, with the two things one may want to do */
export default function LeftMemberBanner({ member, onFix, onReactivate }: Props) {
  const status = member.member_status as MemberStatusValue;
  const when = formatDay(member.left_date ? String(member.left_date) : null);
  const parts = [
    `${STATUS_LABELS[status]}${member.transfer_to_church ? ` la ${member.transfer_to_church}` : ''}${when ? ` din ${when}` : ''}.`,
    member.reason_for_leaving && member.reason_for_leaving !== status ? `Motiv: ${member.reason_for_leaving}.` : '',
  ].filter(Boolean);

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-slate-50 p-4">
      <div className="flex items-start gap-3">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
        <div>
          <p className="font-semibold text-slate-900">Nu mai este membru activ</p>
          <p className="break-words text-slate-700">{parts.join(' ')}</p>
          {member.left_notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{member.left_notes}</p>}
        </div>
      </div>
      {(onFix || onReactivate) && (
        <div className="flex gap-2">
          {onFix && (
            <button type="button" onClick={onFix}
              className="min-h-12 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
              Corectează detaliile
            </button>
          )}
          {onReactivate && (
            <button type="button" onClick={onReactivate}
              className="min-h-12 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-deep">
              Reactivează
            </button>
          )}
        </div>
      )}
    </div>
  );
}
