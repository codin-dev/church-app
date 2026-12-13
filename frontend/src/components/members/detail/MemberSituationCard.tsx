'use client';

import type { ReactNode } from 'react';
import type { Member } from '@/types';
import { MemberStatusBadge } from '@/components/members/memberDisplay';

interface Props {
  member: Member;
  /** Each action is given only to whoever may do it */
  onChangeStatus?: () => void;
  onPromote?: () => void;
  onCreateAccount?: () => void;
}

function Row({ label, children, action, onAction }: { label: string; children: ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
      <div className="min-w-0">
        <p className="text-sm text-slate-600">{label}</p>
        <div className="mt-0.5 break-words font-medium text-slate-900">{children}</div>
      </div>
      {action && onAction && (
        <button type="button" onClick={onAction}
          className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-brand-ink hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40">
          {action}
        </button>
      )}
    </div>
  );
}

/** Where the member stands (status, membership, account), each with the action that changes it right next to it */
export default function MemberSituationCard({ member, onChangeStatus, onPromote, onCreateAccount }: Props) {
  const inactive = member.member_status && member.member_status !== 'active';
  return (
    <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
      <h2 className="mb-1 text-xl font-semibold">Situație</h2>
      <Row label="Status" action={inactive ? 'Reactivează' : 'Schimbă'} onAction={onChangeStatus}>
        <MemberStatusBadge status={member.member_status} />
      </Row>
      <Row label="Tip membru" action={member.is_registered_member ? undefined : 'Promovează'} onAction={onPromote}>
        {member.is_registered_member ? 'Membru înregistrat' : 'Aparținător'}
      </Row>
      <Row label="Cont în aplicație" action={member.user_id || !member.email ? undefined : 'Creează cont'} onAction={onCreateAccount}>
        {member.user_id ? 'Are cont' : 'Fără cont'}
        {member.user_id && member.roles && member.roles.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {member.roles.map(role => (
              <span key={role} className="rounded bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-ink">{role}</span>
            ))}
          </span>
        )}
      </Row>
    </div>
  );
}
