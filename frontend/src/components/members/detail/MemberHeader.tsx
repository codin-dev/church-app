'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, FileBadge, Mail, Pencil, Printer, Send, UserCog } from 'lucide-react';
import type { Member } from '@/types';
import ActionsMenu from '@/components/ui/ActionsMenu';
import { MemberStatusBadge, getInitials } from '@/components/members/memberDisplay';

interface MemberHeaderProps {
  member: Member;
  printing: boolean;
  onPrint: () => void;
  can: { edit: boolean; manage: boolean; letters: boolean; certificates: boolean };
  onRequestUpdate: () => void;
  onChangeStatus: () => void;
}

const buttonClass =
  'inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40 disabled:opacity-60';

/**
 * The record's header: who it is and where they stand, then two everyday buttons (print, edit) and
 * everything rarer in one "⋮" menu, with the status change last and in red.
 */
export default function MemberHeader({ member, printing, onPrint, can, onRequestUpdate, onChangeStatus }: MemberHeaderProps) {
  const inactive = member.member_status && member.member_status !== 'active';
  const noContact = !member.phone_number?.trim() && !member.email?.trim();
  const router = useRouter();
  // Back to where the person came from (a family, a search); the member list when the record was opened directly
  const goBack = () => (window.history.length > 1 ? router.back() : router.push('/dashboard/members'));

  return (
    <div className="mb-6">
      <button type="button" onClick={goBack} className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Înapoi
      </button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-semibold ${
            inactive ? 'bg-slate-100 text-slate-400' : 'bg-brand-50 text-brand-ink'}`} aria-hidden="true">
            {getInitials(member)}
          </div>
          <div className="min-w-0">
            <h1 className={`break-words font-display text-3xl font-semibold tracking-tight ${inactive ? 'text-slate-500 line-through decoration-2' : 'text-ink'}`}>
              {member.full_name}
            </h1>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <MemberStatusBadge status={member.member_status} />
              <span className="inline-flex whitespace-nowrap rounded-full border border-line bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {member.is_registered_member ? 'Membru înregistrat' : 'Aparținător'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={onPrint} disabled={printing}
            className={`${buttonClass} border border-line-strong bg-surface text-slate-800 hover:bg-slate-50`}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            {printing ? 'Se generează…' : 'Printează'}
          </button>
          {can.edit && (
            <Link href={`/dashboard/members/${member.id}/edit`} className={`${buttonClass} bg-brand text-white hover:bg-brand-deep`}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Editează
            </Link>
          )}
          <ActionsMenu
            label="Mai multe acțiuni"
            triggerClassName="flex h-12 w-12 items-center justify-center rounded-xl border border-line-strong bg-surface text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40"
            items={[
              {
                // A disabled item shows no tooltip on a phone, so the reason is in the words
                label: noContact ? 'Cere actualizarea datelor (fișa nu are telefon sau email)' : 'Cere actualizarea datelor',
                icon: Send, onClick: onRequestUpdate, hidden: !can.edit, disabled: noContact,
              },
              { label: 'Scrisoare nouă', icon: Mail, href: `/dashboard/letters/new?memberId=${member.id}`, hidden: !can.letters },
              { label: 'Solicită adeverință', icon: FileBadge, href: `/dashboard/certificates/request?memberId=${member.id}`, hidden: !can.certificates },
              { label: inactive ? 'Statusul membrului…' : 'Schimbă statusul…', icon: UserCog, onClick: onChangeStatus, danger: true, hidden: !can.manage },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
